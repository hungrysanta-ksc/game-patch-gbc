"""Cold-load slot 1 and take the first field step on a local VBA-M libretro core.

Pass a VerifyDungeon campaign-resume boot.json for the exact ROM and symbols.
The only memory input is the battery copy loaded before the first frame.
"""
import argparse
import ctypes as c
import hashlib
import json
import tempfile
from pathlib import Path


class Game(c.Structure):
    _fields_ = [('path', c.c_char_p), ('data', c.c_void_p),
                ('size', c.c_size_t), ('meta', c.c_char_p)]


class System(c.Structure):
    _fields_ = [('name', c.c_char_p), ('version', c.c_char_p),
                ('extensions', c.c_char_p), ('path', c.c_bool), ('extract', c.c_bool)]


class Option(c.Structure):
    _fields_ = [('key', c.c_char_p), ('value', c.c_char_p)]


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def smoke(core, boot, battery, folder, direction, destination, forest=False, flood=False, island=False,
          amur=False, goldor=False, free=False, saronia=False, castle=False, manor=False, circle=False, time_temple=False, une_flight=False, earth_fang=False, grotto_keys=False, earth_road=False):
    rom = Path(boot['rom'])
    image = rom.read_bytes()
    require(boot.get('campaignResume') and hashlib.sha256(image).hexdigest() == boot['romSha256'],
            'Expected the resume cartridge used by this run')
    require(len(battery) == 32768, 'Expected a complete 32 KiB battery')
    callbacks, options = [], {}
    pixel = 0
    audible = 0
    screen = None
    button = None

    log = c.CFUNCTYPE(None, c.c_int, c.c_char_p)(lambda level, fmt: None)

    def environment(cmd, ptr):
        nonlocal pixel
        if cmd == 27:  # GET_LOG_INTERFACE
            c.cast(ptr, c.POINTER(c.c_void_p))[0] = c.cast(log, c.c_void_p).value
        elif cmd in (9, 31):  # system / save directory
            c.cast(ptr, c.POINTER(c.c_char_p))[0] = folder
        elif cmd == 10:
            pixel = c.cast(ptr, c.POINTER(c.c_int))[0]
            return pixel in (0, 1, 2)
        elif cmd == 16:  # SET_VARIABLES, select the core defaults
            table = c.cast(ptr, c.POINTER(Option))
            i = 0
            while table[i].key:
                options[table[i].key] = table[i].value.partition(b'; ')[2].split(b'|')[0]
                i += 1
        elif cmd == 15:
            entry = c.cast(ptr, c.POINTER(Option)).contents
            entry.value = options.get(entry.key)
            return entry.value is not None
        elif cmd in (3, 17):
            c.cast(ptr, c.POINTER(c.c_bool))[0] = cmd == 3
        else:
            return False
        return True

    def video(buf, width, height, pitch):
        nonlocal screen
        if buf and width == 160 and height == 144:
            screen = b''.join(c.string_at(buf + row * pitch, width * (4 if pixel == 1 else 2))
                              for row in range(height))

    def sample(left, right):
        nonlocal audible
        if left or right:
            audible += 1

    def batch(buf, n):
        nonlocal audible
        if buf and n and c.string_at(buf, n * 4).strip(b'\x00'):
            audible += 1
        return n

    def register(name, fn, *signature):
        cb = c.CFUNCTYPE(*signature)(fn)
        callbacks.append(cb)
        getattr(core, 'retro_set_' + name)(cb)

    u, ptr, size = c.c_uint, c.c_void_p, c.c_size_t
    register('environment', environment, c.c_bool, u, ptr)
    register('video_refresh', video, None, ptr, u, u, size)
    register('audio_sample', sample, None, c.c_int16, c.c_int16)
    register('audio_sample_batch', batch, size, ptr, size)
    register('input_poll', lambda: None, None)
    register('input_state', lambda p, d, i, k: int(p == 0 and d == 1 and k == button),
             c.c_int16, u, u, u, u)
    core.retro_get_memory_data.restype = ptr
    core.retro_get_memory_size.restype = size
    core.retro_load_game.restype = c.c_bool
    core.retro_set_controller_port_device.argtypes = [u, u]
    core.retro_load_game.argtypes = [c.POINTER(Game)]
    core.retro_init()
    info = System()
    core.retro_get_system_info(c.byref(info))
    require(info.name == b'VBA-M', 'VBA-M core required')
    buf = c.create_string_buffer(image)
    game = Game(bytes(rom), c.cast(buf, ptr), len(image), None)
    require(core.retro_load_game(c.byref(game)), 'ROM rejected')
    try:
        core.retro_set_controller_port_device(0, 1)
        sram = core.retro_get_memory_data(0)
        require(sram and core.retro_get_memory_size(0) == len(battery), 'SRAM size')
        c.memmove(sram, battery, len(battery))
        ram = core.retro_get_memory_data(2)
        require(ram and core.retro_get_memory_size(2) >= 8192, 'WRAM unavailable')

        def read(key, n=1):
            offset = boot['symbols'][key] - 0xc000
            require(0 <= offset <= 8192 - n, 'Expected WRAM bank 0/1 for ' + key)
            return c.string_at(ram + offset, n)

        def location(field):
            return tuple((read('story_world_' + axis)[0] + field[i] + 7) & 255
                         for i, axis in enumerate('xy'))

        def run(n, key=None):
            nonlocal button
            button = key
            for _ in range(n):
                core.retro_run()
            for key in ('ff3_error', 'memory_fault', 'platform_error', 'scene_fault', 'native_underruns'):
                require(not any(read(key, 2 if key == 'native_underruns' else 1)), key)

        run(150)
        run(6, 5)  # Down
        run(40)
        run(6, 8)  # A
        run(330)
        before = read('field', 80)
        initial, clock = screen, read('native_clock', 2)
        require(initial and before[24] == 255 and before[26] == 165 and
                read('ff3_game_state', 1024) == battery[:1024], 'Slot 1 did not resume')
        previous = audible
        steps = 1
        if earth_road:
            start = location(before)
            require(start == (196, 45) and destination == 187 and direction == 4
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 0
                    and battery[20] == 31 and battery[33] & 31 == 15 and battery[46] & 30 == 30
                    and all(battery[192:224].count(item) == 1 and battery[224 + battery[192:224].index(item)] == 1
                            for item in (157, 163)), 'Expected the northern exit, Earth jobs and both keys')
            run(6, direction)
            run(160)
        elif castle:
            start = location(before)
            require(start == (82, 69) and destination == 255 and direction == 5
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 0
                    and not battery[11] and battery[46] & 32 and battery[37] & 8
                    and all(battery[256 + 64*i] == 11 for i in range(4)),
                    'Expected a post-Garuda party of four Dragoons at the castle')
            run(6, direction)
            run(100)
        elif earth_fang:
            start = location(before)
            require(start == (212, 94) and destination == 180 and direction == 5
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 0
                    and battery[20] == 29 and battery[36] & 32 and battery[40] & 32
                    and battery[5:8] == bytes([211, 95, 3]) and 161 in battery[192:224]
                    and battery[768+115] == 4, 'Expected Earth Fang, parked ship and storage')
            for key, target in [(direction, (212, 95)), (6, (211, 95))]:
                run(6, key)
                run(120)
                require(location(read('field', 80)) == target, 'Approach parked Invincible')
            run(6, 8)
            run(240)
            steps = 2
        elif une_flight:
            start = location(before)
            require(start == (251, 65) and destination == 255 and direction == 7
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 7
                    and battery[20] == 28 and not battery[11] and battery[40] & 16 and battery[43] & 128
                    and 159 in battery[192:224] and 162 not in battery[192:224], 'Expected Invincible and Fire Fang')
            for _ in range(10):
                run(1, direction)
                if read('field', 6)[5]:
                    break
            run(120)
        elif time_temple:
            start = location(before)
            require(start == (43, 146) and destination == 122 and direction == 4
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 6
                    and battery[20] == 27 and battery[41] & 2 and not battery[185] & 128
                    and battery[192:224].count(162) == 1, 'Expected one lute and a cleared pedestal')
            run(6, 8)
            run(240)
            water = read('field', 80)
            require(water[23] == 4 and water[79] == 6 and location(water) == start
                    and read('story_world')[0], 'Dive above Time Temple')
            run(6, direction)
            run(240)
        elif circle:
            start = location(before)
            require(start == (126, 192) and destination == 255 and direction == 4
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 0
                    and battery[20] == 26 and not battery[11] and (battery[32] & 192) == 192
                    and battery[1:4] == bytes([126, 192, 3]), 'Expected Nautilus after event 86')
            run(6, 8)
            run(200)
            aboard = read('field', 80)
            require(aboard[79] == 6 and location(aboard) == start, 'Nautilus boarding')
            for _ in range(10):
                run(1, direction)
                if read('field', 6)[5]:
                    break
            run(100)
        elif manor or grotto_keys:
            start = location(before)
            require(start == (127, 191) and destination == 57 and direction == 5
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 0
                    and (grotto_keys or (battery[11] == 7 and battery[41] & 1 and battery[32] & 64))
                    and battery[1:4] == bytes([126, 192, 3]), 'Expected the parked Nautilus')
            if grotto_keys:
                require(not battery[11] and battery[20] == 30 and battery[38] & 192 == 192
                        and battery[41] & 16 and battery[5:8] == bytes([44, 65, 3])
                        and all(battery[192:224].count(item) == 1 and battery[224 + battery[192:224].index(item)] == 1
                                for item in (157, 163)), 'Two keys and both ships')
            run(6, direction)
            run(100)
            require(location(read('field', 80)) == (127, 192) and read('story_world')[0], 'Manor exit step')
            run(6, 4)
            run(200)
            steps = 2
            current = read('field', 80)
            require(not read('story_world')[0] and not current[79] and not current[19]
                    and not read('story_transition')[0] and not read('npc_active')[0]
                    and tuple((v + 7) & 63 for v in current[:2]) == (10, 3)
                    and read('ff3_game_state', 12)[11] == battery[11], 'Doga manor reentry')
            if grotto_keys:
                for y in (4, 5, 6):
                    run(6, direction)
                    run(100)
                    current = read('field', 80)
                    require(current[24] == 57 and not current[19] and not read('npc_active')[0]
                            and not read('story_transition')[0] and tuple((v + 7) & 63 for v in current[:2]) == (10, y),
                            'Cleared portal should remain inactive')
                    steps += 1
                require(read('ff3_game_state', 256)[192:] == battery[192:256], 'Key inventory on revisit')
        elif saronia:
            # The crashed ship is gone. Approach the same gate from the
            # south on foot. Event 38 goes directly to room 48.
            start = location(before)
            require(start == (82, 74) and direction == 5 and destination == 48
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 0
                    and battery[:4] == bytes([0, 83, 71, 3]) and not battery[47] & 64
                    and all(not battery[258 + 64*i] & 192 for i in range(4)), 'Expected Saronia crash save')
            run(6, 5)
            run(96)
            require(location(read('field', 80)) == (82, 75) and read('story_world')[0], 'South step')
            run(6, 4)
            run(200)
            steps = 2
            current = read('field', 80)
            require(not read('story_world')[0] and not current[79] and not current[19]
                    and not read('story_transition')[0] and not read('npc_active')[0]
                    and tuple(current[:2]) == (9, 15) and not read('ff3_game_state')[0],
                    'Foot gate did not return control at Saronia')
        elif forest:
            # C911 / 9319 selects 24 after Hein. Track completed tiles,
            # including the two changes of direction within the script.
            require(direction == 5 and destination == 255 and location(before) == (41, 66)
                    and battery[35] & 2, 'Expected the post-Hein forest save and Down')
            path, spin = [], []
            counter = int.from_bytes(before[28:30], 'little')
            for frame in range(110):
                run(1, direction if frame < 10 else None)
                current = read('field', 80)
                if current[69] and (not spin or spin[-1] != current[69]):
                    spin.append(current[69])
                if int.from_bytes(current[28:30], 'little') != counter:
                    counter += 1
                    # D219 can start the next step on the same tick.
                    require(read('npc_event')[0] == 24 and
                            int.from_bytes(current[28:30], 'little') == counter, 'Forest step ownership')
                    path.append(location(current))
            require(path == [(41, 67), (40, 67), (41, 67), (42, 67), (41, 67)],
                    'Wrong forest walk')
            steps = len(path)
            # 9274 refreshes temporary condition flags, F2 sets switch 7E.
            expected = bytearray(battery[:1024])
            expected[33] &= 127
            expected[46] &= 63
            # D904 clears switch 7E on draw 64. A new LCD sample can
            # already show the restored zero instead of the final count.
            expected[47] &= 131
            require(spin in (list(range(1, 64)), list(range(1, 65))) and not current[69],
                    'Forest rotation did not complete one cycle')
            require(read('ff3_game_state', 1024) == expected and
                    not read('npc_active')[0] and not read('npc_error')[0] and
                    current[4] == 4 and not current[19] and not current[38],
                    'Forest event did not release controls cleanly')
        elif island:
            # 150 joins Aria, 151 grants the shard. 77 must still be
            # pending when we leave the temple and enter the cave.
            # A campaign encounter may put the save one step farther
            # south, after fleeing. Resume the remaining route there.
            start = location(before)
            require((start, direction) in (((201, 153), 5), ((201, 154), 7)) and destination == 67
                    and battery[8] == before[23] == 2 and battery[15] == before[79] == 0
                    and battery[11] == 5 and battery[38] & 8 and (battery[41] & 192) == 128,
                    'Expected the Water Temple island save with Aria, shard and closed seal')
            # Walk around the temple to the C1CE gate at (205, 148).
            # Release on acceptance so a second tile cannot slip in.
            route = 'DRRUUUUURRU' if direction == 5 else 'RRUUUUURRU'
            steps = len(route)
            x, y = start
            for i, move in enumerate(route, 1):
                key, dx, dy = {'D': (5, 0, 1), 'R': (7, 1, 0), 'U': (4, 0, -1)}[move]
                x, y = x + dx, y + dy
                sound, tick = audible, read('native_clock', 2)
                for _ in range(10):
                    run(1, key)
                    if read('field', 6)[5]:
                        break
                run(28 if i < steps else 160)
                current = read('field', 80)
                require(current[23] == 2 and not current[79] and not current[5]
                        and not current[10] and not current[19] and not current[38]
                        and not read('story_transition')[0], 'Water island stalled at step ' + str(i))
                if i < steps:
                    require(current[24] == 255 and location(current) == (x, y),
                            'Wrong water island position at step ' + str(i))
                require(audible > sound and read('native_clock', 2) != tick,
                        'No audio at water island step ' + str(i))
            require(tuple(current[:2]) == (23, 1) and current[25] == 10
                    and read('ff3_game_state', 1024) == battery[:1024],
                    'Water Cave entrance or party mismatch')
        elif amur or goldor:
            # 939B consumes the flood bit. Event 79 removes Aria and
            # grants the Water jobs only after the return to Amur.
            start = location(before)
            require(start == (171, 183) and read('story_world')[0]
                    and battery[8] == before[23] == 3 and battery[15] == before[79] == 0
                    and not battery[11] and not (battery[17] & 128)
                    and (battery[33] & 31) == 7 and battery[33] & 32,
                    'Expected the restored surface save one step south of Amur')
            if amur:
                # C1CE enters room 0 at the town gate. Room 79 is the
                # separate entrance used when leaving the inn.
                require(direction == 4 and destination == 0, 'Expected Up to Amur')
            else:
                # Events 153, 81 and 82. C911 / 9319 tests switch 42,
                # not an inventory slot, for safe passage through the marsh.
                require(direction == 5 and destination == 255 and (battery[40] & 132) == 132
                        and battery[37] & 4, 'Expected Down after the sewer rescue and marsh shoes')
            run(6, direction)
            run(160)
            current = read('field', 80)
            require(current[23] == 3 and not current[79] and not read('story_transition')[0]
                    and not current[10] and not current[19] and not current[38]
                    and read('ff3_game_state', 1024) == battery[:1024],
                    'Amur field or restored party mismatch')
            if amur:
                require(not read('story_world')[0] and tuple(current[:2]) == (8, 22),
                        'Wrong Amur entrance')
            else:
                require(read('story_world')[0] and current[4] == 4 and location(current) == (171, 184),
                        'Wrong first step toward Goldor')
        elif flood or free:
            # AE5C stores the camera corner. C859 restores the flying
            # Enterprise and the surface travel row without another lift.
            x, y = ((t + 7) & 255 for t in battery[9:11])
            if free:
                require((x, y) == (169, 184) and battery[40] & 2 and not battery[32] & 32
                        and not battery[164] & 64, "Expected defeated Goldor and released Enterprise")
            require(direction == (4 if free else 5) and destination == 255 and battery[32] & 16
                    and battery[8] == before[23] == (3 if free else 2) and battery[15] == before[79] == 4
                    and location(before) == (x, y), 'Expected surface in flight and correct direction')
            # The restored world uses its main travel table. Only the flood
            # overlay uses the alternate row with a zero encounter rate.
            travel = 5440 if free else 0x2f40
            row = (read('world_first_bank')[0] + 4) * 16384 + travel + 7 * before[79]
            require(row + 7 <= len(image) and image[row + 4] == read('world_sound')[0]
                    and image[row + 5] == before[25] and (free or not before[25]), 'Surface travel row not restored')
            # Flying is faster than walking. Release on the first accepted
            # step before polling can start a second one.
            for _ in range(10):
                run(1, direction)
                if read('field', 6)[5]:
                    break
            run(100)
        else:
            run(10, direction)
            run(100)
        after = read('field', 80)
        if flood or free:
            # The mountain south of the parked ship blocks the Enterprise.
            target = (x, (y - 1 if free else y + 1) & 255)
            require(after[23] == before[23] and after[79] == 4 and location(after) == target
                    and after[4] == (8 if free else 4) and not after[10] and not after[19] and not after[38],
                    'Expected one flight step')
        require(read('native_clock', 2) != clock and screen != initial and
                int.from_bytes(after[28:30], 'little') == int.from_bytes(before[28:30], 'little') + steps
                and after[24] == destination and after[26] == 165 and not after[5]
                and not after[16] and not after[39], 'First step or destination failed')
        require(audible > previous, 'No audio during field movement')
        require(c.string_at(sram, len(battery)) == battery, 'Unexpected SRAM change')
        result = dict(core=info.name.decode(), version=info.version.decode(), rom=boot['romSha256'],
                      save=hashlib.sha256(battery).hexdigest(), slot=1, map=after[24], steps=steps, audio=True)
        if earth_road:
            require(tuple((b + 7) & 63 for b in after[:2]) == (15, 27)
                    and not read('story_world')[0] and not read('story_transition')[0]
                    and not read('npc_active')[0], 'Tower entrance')
            result.update(world=after[23], start=start, entrance=(15, 27), keys=[163, 157])
        if castle:
            require(location(after) == (82, 70) and read('story_world')[0] and not after[79]
                    and not read('story_transition')[0] and not read('npc_active')[0], 'Castle exit step')
            result.update(world=after[23], vehicle=after[79], start=start, end=location(after), guest=battery[11])
        if earth_fang:
            require(after[23] == 3 and not read('story_world')[0] and not read('story_transition')[0]
                    and not read('npc_active')[0], 'Reboard after Earth Fang')
            result.update(world=after[23], start=start, cabin=after[24], fang=True)
        if une_flight:
            require(location(after) == (252, 65) and after[23] == 3 and after[79] == 7
                    and read('story_world')[0] and not read('story_transition')[0]
                    and not read('npc_active')[0], 'Invincible flight')
            result.update(world=after[23], vehicle=after[79], start=start, end=location(after), guest=battery[11])
        if time_temple:
            require(after[23] == 4 and after[79] == 6 and not read('story_world')[0]
                    and not read('story_transition')[0] and not read('npc_active')[0]
                    and tuple((v + 7) & 63 for v in after[:2]) == (30, 3)
                    and read('ff3_game_state', 256)[192:224].count(162) == 1, 'Time Temple reentry')
            result.update(world=after[23], vehicle=after[79], start=start, entrance=(30, 3), lute=True)
        if circle:
            require(location(after) == (126, 191) and after[23] == 3 and after[79] == 6
                    and read('story_world')[0] and not after[10], 'Nautilus departure')
            result.update(world=after[23], vehicle=after[79], start=start, end=location(after), dive=True)
        if grotto_keys:
            result.update(world=after[23], start=start, keys=[163, 157], portal=False, end=(10, 6))
        if manor:
            result.update(world=after[23], start=start, entrance=(10, 3), guest=battery[11], ship=(126, 192))
        if saronia:
            result.update(world=after[23], vehicle=after[79], start=start, entrance=(16, 22))
        if island:
            result.update(world=after[23], vehicle=after[79], start=start,
                          gate=(x, y), entrance=tuple(after[:2]), guest=battery[11])
        if amur:
            result.update(world=after[23], vehicle=after[79], start=start,
                          gate=(171, 182), entrance=tuple((v + 7) & 63 for v in after[:2]),
                          guest=battery[11], crystals=battery[33] & 31)
        if goldor:
            result.update(world=after[23], vehicle=after[79], start=start, end=location(after),
                          sewerOpen=True, rescued=True, marshShoes=True)
        if free:
            result.update(world=after[23], vehicle=after[79], start=(x, y), end=location(after), released=True)
        if flood:
            result.update(world=after[23], vehicle=after[79], start=(x, y), end=location(after))
            # C966 uses the camera saved in bytes 12/13, not the one
            # restored by AE97 in 9/10. The inward step belongs to
            # neither map. A fresh flight east takes the outward gate.
            require((x, y) == (32, 222), 'Use the campaign save immediately after crossing')
            coast = tuple((v + 7) & 255 for v in battery[12:14])
            require(coast == (127, 66), 'Lost pre-crossing camera')
            for key, world, target in [(5, 0, coast), (7, 2, (x, y))]:
                previous, clock = audible, read('native_clock', 2)
                run(4, key)
                run(160)
                crossed = read('field', 80)
                require(crossed[23] == world and crossed[79] == 4 and location(crossed) == target
                        and crossed[24] == 255 and crossed[26] == 165 and not crossed[5]
                        and not crossed[10] and not crossed[19] and not crossed[38] and not crossed[39]
                        and not read('story_transition')[0], 'Failed airship return to world ' + str(world))
                require(audible > previous and read('native_clock', 2) != clock,
                        'No audio across the world boundary')
            require(c.string_at(sram, len(battery)) == battery, 'World crossing wrote to SRAM')
            result.update(returned=coast, outbound=location(crossed))
        return result
    finally:
        core.retro_unload_game()
        core.retro_deinit()


if __name__ == '__main__':
    keys = dict(up=4, down=5, left=6, right=7)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('core', type=Path)
    parser.add_argument('boot', type=Path)
    parser.add_argument('--direction', choices=keys, default='up')
    parser.add_argument('--map', type=int, default=103)
    route = parser.add_mutually_exclusive_group()
    route.add_argument('--hein-forest', action='store_true', help='Check step trigger 07 after Hein')
    route.add_argument('--flood-airship', action='store_true', help='Check flooded world flight with --direction down --map 255')
    route.add_argument('--water-island', action='store_true', help='Walk to --map 67 with --direction down from the temple or right after the encounter')
    route.add_argument('--amur-surface', action='store_true', help='Reenter Amur from the restored world with --direction up --map 0')
    route.add_argument('--saronia-foot', action='store_true', help='Enter Saronia on foot with --direction down --map 48')
    route.add_argument('--grotto-keys', action='store_true', help='Walk past the cleared manor portal with --direction down --map 57')
    route.add_argument('--earth-road', action='store_true', help='Enter Crystal Tower with --direction up --map 187')
    route.add_argument('--earth-fang', action='store_true', help='Board after the Dark Cave with --direction down --map 180')
    route.add_argument('--une-flight', action='store_true', help='Fly the Invincible with --direction right --map 255')
    route.add_argument('--time-temple', action='store_true', help='Dive after the lute and reenter with --direction up --map 122')
    route.add_argument('--circle-ship', action='store_true', help='Board after event 86 and fly up with --map 255')
    route.add_argument('--doga-manor', action='store_true', help='Reenter the manor with Doga using --direction down --map 57')
    route.add_argument('--garuda-castle', action='store_true', help='Walk south after Garuda with --direction down --map 255')
    route.add_argument('--free-enterprise', action='store_true', help='Fly north after Goldor with --direction up --map 255')
    route.add_argument('--goldor-road', action='store_true', help='Leave Amur with marsh shoes using --direction down --map 255')
    args = parser.parse_args()
    config = json.loads(args.boot.read_text(encoding='utf-8'))
    save = Path(config['home'], 'Saves', Path(config['rom']).with_suffix('.srm').name)
    with tempfile.TemporaryDirectory() as tmp:
        print(json.dumps(smoke(c.CDLL(str(args.core.resolve())), config, save.read_bytes(),
                               tmp.encode(), keys[args.direction], args.map, args.hein_forest,
                               args.flood_airship, args.water_island, args.amur_surface, args.goldor_road, args.free_enterprise, args.saronia_foot, args.garuda_castle, args.doga_manor, args.circle_ship, args.time_temple, args.une_flight, args.earth_fang, args.grotto_keys, args.earth_road)))
