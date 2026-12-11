def produce(robot, factory):
    # Finish the current load at its original destination after a group change.
    destination = None
    load_kind = None
    while True:
        group = robot.group
        if robot.cargo_count():
            if destination is None:
                if group.mines and group.smelters and robot.cargo_count(group.mines[0].resource) == robot.cargo_count():
                    destination = group.smelters[0]
                    load_kind = "ore"
                else:
                    robot.wait(1)
                    continue
            robot.move_to(destination)
            if load_kind == "ore":
                if not destination.busy:
                    robot.start(destination)
                if not robot.put(destination, count=robot.capacity):
                    robot.wait(1)
            else:
                if not robot.deliver(destination):
                    robot.wait(1)
            if robot.cargo_count() == 0:
                destination = None
                load_kind = None
            continue

        if not group.mines or not group.smelters or not group.deliveries:
            robot.wait(1)
            continue
        name = group.name
        mine = group.mines[0]
        smelter = group.smelters[0]
        delivery = group.deliveries[0]

        robot.move_to(smelter)
        if robot.group.name != name:
            continue
        if robot.take(smelter, count=robot.capacity):
            destination = delivery
            load_kind = "product"
            continue
        if not smelter.busy:
            robot.start(smelter)
        if robot.group.name != name:
            continue
        if smelter.input_count() < smelter.input_capacity:
            robot.move_to(mine)
            if robot.group.name != name:
                continue
            if robot.mine(mine):
                destination = smelter
                load_kind = "ore"
        robot.wait(0.1)
