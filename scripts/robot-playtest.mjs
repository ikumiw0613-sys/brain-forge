import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const base = new URL(process.env.ROBOT_PLAYTEST_URL ?? 'http://127.0.0.1:5173')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Use a loopback Vite dev server')
const url = new URL('/robot/?playtest=1', base)
let transport = process.env.ROBOT_PLAYTEST_TRANSPORT ?? 'webmcp'
assert.ok(['webmcp', 'playwright'].includes(transport), 'Unknown playtest transport')
const browser = await chromium.launch({
  channel: process.env.ROBOT_PLAYTEST_CHANNEL ?? 'chrome',
  args: [
    transport === 'webmcp' ? '--enable-features=WebMCP,WebMCPTesting' : '--disable-features=WebMCP,WebMCPTesting',
    '--disable-webgl',
  ],
})
const page = await browser.newPage()
const browserErrors = []
page.on('pageerror', error => browserErrors.push(error.message))
page.on('console', message => {
  if (message.type() === 'error' && message.text().includes('WebMCP')) browserErrors.push(message.text())
})

async function until(description, probe, timeout = 25_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const result = await probe()
    if (result) return result
    await delay(100)
  }
  throw new Error(`Timed out: ${description}`)
}

const requiredTools = [
  'get_factory_state', 'get_robot_status', 'get_facility_status', 'get_groups',
  'get_python_errors', 'get_production_metrics', 'set_python_code', 'run_program',
  'stop_program', 'assign_robot', 'assign_group', 'build_facility', 'add_facility_to_group',
]

async function rawCall(name, args = {}) {
  if (transport === 'webmcp') return page.webmcp.callTool(name, args)
  const [result] = await callThroughPlaywright([{ name, args }])
  return result
}

function callThroughPlaywright(calls) {
  return page.evaluate(calls => Promise.all(calls.map(({ name, args }) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Playtest page did not answer')), 3000)
    document.dispatchEvent(new CustomEvent('robot-playtest:call', {
      detail: { name, args, reply: result => {
        clearTimeout(timer)
        resolve(result)
      } },
    }))
  }))), calls)
}

async function call(name, args) {
  const result = await rawCall(name, args)
  assert.ok(result && !result.isError, `${name}: ${JSON.stringify(result)}`)
  return JSON.parse(result.content[0].text)
}

async function loadFixture(preloadOre = false) {
  if (transport === 'playwright') url.searchParams.set('transport', 'playwright')
  await page.goto(url.href)
  if (transport === 'webmcp' && !(await page.evaluate(() => !!document.modelContext))) {
    transport = 'playwright'
    url.searchParams.set('transport', 'playwright')
    await page.goto(url.href)
  }
  await page.getByText('テストセッション', { exact: true }).waitFor({ timeout: 5000 })
  const fixture = await page.evaluate(async preloadOre => {
    const engine = await import('/src/robot-factory/engine/simulation.ts')
    const storage = await import('/src/robot-factory/engine/storage.ts')
    let state = engine.createInitialFactoryState()
    state.money = 5000
    state.totalRevenue = 250
    state.onboarding.status = 'skipped'
    state = engine.advanceFactory(state, 0.05).state
    state = engine.purchaseRecipe(state, 'copper_ingot').state
    const second = engine.purchaseRobot(state)
    if (!second.robot) throw new Error(second.error)
    state = second.state
    const result = {}
    for (const [material, positions] of [['iron', [[5, 5], [6, 5]]], ['copper', [[18, 5], [17, 5]]]]) {
      const created = engine.createFacilityGroup(state, material)
      if (!created.group) throw new Error(created.error)
      const groupId = created.group.id
      state = created.state
      for (const facilityId of [`mine_${material}`, 'delivery_1']) {
        const membership = engine.addFacilityToGroup(state, groupId, facilityId)
        if (membership.error) throw new Error(membership.error)
        state = membership.state
      }
      const facilities = []
      for (const [x, y] of positions) {
        const build = engine.purchaseFacility(state, 'smelter', x, y)
        if (!build.facility) throw new Error(build.error)
        const membership = engine.addFacilityToGroup(build.state, groupId, build.facility.id)
        if (membership.error) throw new Error(membership.error)
        state = membership.state
        facilities.push(build.facility.id)
      }
      result[material] = { groupId, facilities }
    }
    if (preloadOre) {
      state.facilities.find(facility => facility.id === result.copper.facilities[0]).inputInventory.copper_ore = 1
    }
    window.localStorage.setItem(storage.ROBOT_FACTORY_SAVE_KEY, 'original-save-sentinel')
    if (!storage.saveFactoryState(state, true)) throw new Error('Failed to save fixture')
    return result
  }, preloadOre)
  await page.reload()
  await page.getByRole('button', { name: '4×', exact: true }).click()
  if (transport === 'webmcp') {
    await until('WebMCP tool registration', async () => {
      const names = (await page.webmcp.tools()).map(tool => tool.name)
      return requiredTools.every(name => names.includes(name))
    }, 5000)
  }
  await until('Pyodide Worker readiness', async () => {
    const errors = await call('get_python_errors')
    assert.notEqual(errors.pythonStatus, 'error', errors.pythonError)
    return errors.pythonStatus === 'ready'
  })
  return fixture
}

async function assignAndRun(robotId, groupId, func) {
  await call('assign_group', { robotId, groupId })
  await call('assign_robot', { robotId, file: 'main.py', func })
  assert.deepEqual(await call('run_program', { robotId }), { queued: true })
}

async function saveCode(file, code) {
  await call('set_python_code', { file, code })
}

async function facilityStatus(id) {
  return (await call('get_facility_status')).find(facility => facility.id === id)
}

async function checkErrors() {
  const errors = await call('get_python_errors')
  assert.equal(errors.mainError, null)
  assert.deepEqual(errors.robots, [])
  assert.deepEqual(browserErrors, [])
}

const smelt = `def smelt(robot, factory, m):
    while True:
        for sme in robot.group.smelters:
            if not sme.busy:
                robot.move_to(sme)
                robot.start(sme, m)

        robot.wait(0.1)
`
const directWrapper = `def smelt_copper(robot, factory):
    smelt(robot, factory, "copper_ingot")
`
const importedWrapper = `from tasks import smelt as shared_smelt

def smelt_copper(robot, factory):
    shared_smelt(robot, factory, "copper_ingot")
`

async function verifyWrapper(variant) {
  const { copper } = await loadFixture(true)
  let mainCode = `${smelt}\n${directWrapper}`
  if (variant === 'cross-file alias') {
    await saveCode('tasks.py', smelt)
    mainCode = importedWrapper
  } else if (variant === 'redefined alias') {
    await saveCode('tasks.py', 'def identity(value):\n    return value\n')
    mainCode = `from tasks import identity as smelt\n\n${mainCode}`
  } else if (variant === 'rebound alias') {
    await saveCode('tasks.py', smelt)
    mainCode = `from tasks import smelt, smelt as helper, smelt as sorter, smelt as conditional_sorter

helper = abs
if True:
    from math import fabs as conditional_sorter

def score(value, sorter=abs):
    return helper(value) + sorter(value) + conditional_sorter(value)

def smelt_copper(robot, factory):
    if sorted([-2, 1], key=score) == [1, -2]:
        smelt(robot, factory, "copper_ingot")
`
  }
  await saveCode('main.py', mainCode)
  await assignAndRun('robot_1', copper.groupId, 'smelt_copper')
  try {
    await until('copper ingot from wrapper', async () => {
      await checkErrors()
      return (await facilityStatus(copper.facilities[0])).outputInventory.copper_ingot === 1
    })
  } catch (error) {
    console.error('Wrapper state:', (await call('get_robot_status'))[0], await facilityStatus(copper.facilities[0]))
    throw error
  }
  await call('stop_program', { robotId: 'robot_1' })
  console.log(`PASS ${variant}: 1 copper ingot`)
}

async function verifyEditorReopen() {
  const workspace = page.getByLabel('Python コードエディター', { exact: true })
  const editor = workspace.getByRole('textbox')
  const edits = [
    { name: 'set_python_code', args: { file: 'main.py', code: '# external edit' } },
    { name: 'set_python_code', args: { file: 'tasks.py', code: '# second external edit' } },
  ]
  if (transport === 'playwright') {
    for (const result of await callThroughPlaywright(edits)) assert.ok(result && !result.isError)
  } else {
    await Promise.all(edits.map(({ name, args }) => call(name, args)))
  }
  await workspace.getByRole('tab', { name: 'tasks.py', exact: true }).click()
  await editor.getByText('# second external edit', { exact: true }).waitFor()
  await workspace.getByRole('tab', { name: 'main.py', exact: true }).click()
  await editor.getByText('# external edit', { exact: true }).waitFor()
  await editor.fill('# manually saved')
  await workspace.getByRole('button', { name: '保存', exact: true }).click()
  assert.equal((await call('get_factory_state')).files['main.py'], '# manually saved')
  await page.getByRole('button', { name: 'エディターを隠す', exact: true }).click()
  await page.getByRole('button', { name: 'コードエディター', exact: true }).click()
  assert.equal(await editor.textContent(), '# manually saved')
  console.log('PASS editor reopen retains the latest saved source')
}

async function verifyProduction() {
  const fixture = await loadFixture()
  assert.equal((await rawCall('run_program', { robotId: 'missing' })).isError, true)
  assert.equal((await rawCall('set_python_code', { file: 'main.py', code: 123 })).isError, true)
  assert.equal((await rawCall('set_python_code', { file: 'main.py', code: `# ${'😀'.repeat(10_000)}` })).isError, true)
  await saveCode('tasks.py', `def supply(robot, mine, furnace, ore):
    robot.move_to(mine)
    if robot.mine(mine):
        robot.move_to(furnace)
        if robot.put(furnace, ore):
            print("supplied", furnace.id, ore)
            return True
    return False

def produce(robot, factory, ore, ingot):
    while True:
        mine = robot.group.mines[0]
        depot = robot.group.deliveries[0]
        for furnace in robot.group.smelters:
            if not furnace.busy and furnace.input_count(ore) == 0:
                supply(robot, mine, furnace, ore)
            robot.move_to(furnace)
            if not furnace.busy and furnace.input_count(ore) > 0:
                robot.start(furnace, recipe=ingot)
            if furnace.output_count(ingot) > 0:
                if robot.take(furnace, ingot):
                    robot.move_to(depot)
                    robot.deliver(depot, ingot)
        robot.wait(0.1)
`)
  await saveCode('main.py', `from tasks import produce as run_line

def iron(robot, factory):
    run_line(robot, factory, "iron_ore", ingot="iron_ingot")

def copper(robot, factory):
    run_line(robot, factory, "copper_ore", ingot="copper_ingot")
`)
  await assignAndRun('robot_1', fixture.iron.groupId, 'iron')
  await assignAndRun('robot_2', fixture.copper.groupId, 'copper')
  await until('both ingots delivered and four initial smelters active', async () => {
    await checkErrors()
    const { deliveredByItem } = await call('get_production_metrics')
    const facilities = await call('get_facility_status')
    return deliveredByItem.iron_ingot > 0 && deliveredByItem.copper_ingot > 0
      && [...fixture.iron.facilities, ...fixture.copper.facilities].every(id =>
        facilities.some(facility => facility.id === id && facility.busyTimeSec > 0))
  })
  const beforeExpansion = await call('get_production_metrics')
  const added = await call('build_facility', { type: 'smelter', x: 16, y: 5 })
  await call('add_facility_to_group', { facilityId: added.id, groupId: fixture.copper.groupId })
  await until('new smelter receives copper and produces without restarting robots', async () => {
    await checkErrors()
    const facility = await facilityStatus(added.id)
    return facility.outputInventory.copper_ingot > 0
  })
  const robots = await call('get_robot_status')
  const groups = await call('get_groups')
  const facilities = await call('get_facility_status')
  for (const [robotId, material] of [['robot_1', 'iron'], ['robot_2', 'copper']]) {
    const group = groups.find(group => group.id === fixture[material].groupId)
    assert.deepEqual(group.robotIds, [robotId])
    assert.equal(robots.find(robot => robot.id === robotId).assignment.func, material)
    const logs = robots.find(robot => robot.id === robotId).lastLogs.filter(line => line.startsWith('supplied '))
    assert.ok(logs.length > 0)
    for (const line of logs) {
      const [, id, ore] = line.split(' ')
      assert.ok(group.facilityIds.includes(id), line)
      assert.equal(ore, `${material}_ore`)
    }
    const other = material === 'iron' ? 'copper' : 'iron'
    for (const facility of facilities.filter(item => group.facilityIds.includes(item.id) && item.type === 'smelter')) {
      assert.equal(facility.inputInventory[`${other}_ore`] ?? 0, 0)
      assert.equal(facility.outputInventory[`${other}_ingot`] ?? 0, 0)
    }
  }
  const metrics = await call('get_production_metrics')
  assert.ok(metrics.totalRevenue >= beforeExpansion.totalRevenue && metrics.totalRevenue > 250)
  assert.ok(metrics.productionPerMin > 0 && metrics.facilityUtilizationPct > 0)
  assert.ok((await call('get_factory_state')).smeltedTotal >= metrics.smeltedTotal)
  for (const robotId of ['robot_1', 'robot_2']) await call('stop_program', { robotId })
  assert.ok((await call('get_robot_status')).every(robot => robot.state === 'idle' && !robot.activeAction))
  await checkErrors()
  console.log('PASS production:', JSON.stringify({ transport, added: added.id, metrics }))
}

async function verifySharedProduction() {
  const fixture = await loadFixture()
  const source = await readFile(new URL('../docs/robot-group-production.py', import.meta.url), 'utf8')
  await saveCode('main.py', source)
  await call('assign_robot', { robotId: 'robot_1', file: 'main.py', func: 'produce' })
  const group = page.getByRole('combobox', { name: 'R-1 の所属グループ' })
  await group.selectOption(fixture.iron.groupId)
  await call('run_program', { robotId: 'robot_1' })
  await until('iron ingot delivered', async () => {
    await checkErrors()
    return (await call('get_production_metrics')).deliveredByItem.iron_ingot > 0
  }, 60000)
  await group.selectOption(fixture.copper.groupId)
  await until('copper ingot delivered after group change', async () => {
    await checkErrors()
    return (await call('get_production_metrics')).deliveredByItem.copper_ingot > 0
  }, 60000)
  assert.deepEqual((await call('get_robot_status'))[0].assignment, { file: 'main.py', func: 'produce' })
  await group.selectOption('')
  await delay(2000)
  await checkErrors()
  await call('stop_program', { robotId: 'robot_1' })
  console.log('PASS shared production after UI group changes and unassignment')
}

try {
  console.log(`Chromium ${browser.version()}`)
  if (process.argv.includes('--shared-production')) {
    await verifySharedProduction()
    process.exitCode = 0
  } else {
  await page.goto(new URL('/robot/', base).href)
  if (await page.evaluate(() => !!document.modelContext)) assert.deepEqual(await page.webmcp.tools(), [])
  await verifyWrapper('same-file wrapper')
  await verifyWrapper('cross-file alias')
  await verifyWrapper('redefined alias')
  await verifyWrapper('rebound alias')
  await verifyEditorReopen()
  if (!process.argv.includes('--wrappers-only')) await verifyProduction()
  assert.equal(await page.evaluate(async () => {
    const { ROBOT_FACTORY_SAVE_KEY } = await import('/src/robot-factory/engine/storage.ts')
    return window.localStorage.getItem(ROBOT_FACTORY_SAVE_KEY)
  }), 'original-save-sentinel')
  console.log(`PASS test save isolation (${transport})`)
  }
} finally {
  await browser.close()
}
