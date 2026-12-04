const calibrationSource = 'factory'
const calibrationMode = 'calibration'

export const factoryPath = '/prototypes/conveyor/'
export const calibrationMissionPath = `/?from=${calibrationSource}`

export function isCalibrationLaunch(search: string): boolean {
  return new URLSearchParams(search).get('from') === calibrationSource
}

export function isCalibrationMode(search: string): boolean {
  return new URLSearchParams(search).get('mode') === calibrationMode
}
