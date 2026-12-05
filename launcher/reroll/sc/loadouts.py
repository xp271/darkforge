# -*- coding: utf-8 -*-
"""Grace Loadouts（装备组合）：集成 grace_loadouts.dll 的赐福菜单与文本。
原 mod 菜单占用了选项编号 61，与「卢恩银行」（sc/runebank.py）冲突，且状态机结构与整合包重构后的
赐福主菜单不兼容（自带合并工具无法直接合并）。这里在整合包生成脚本覆盖包时自动写入：
  - 状态机（默认 2147483556，撞号顺延）：保存 / 装备 1~5 号组合，通过事件标记 78700~78714 与 DLL 通信；
    子菜单状态机 2147483556 的指令与条件字节码与原版 GraceLoadouts 保持逐字节一致；
  - 主菜单入口：在「更多选项」前插入「装备组合」（79920000），使用空闲选项编号（从 62 起顺延）；
  - 菜单文本（79920000~79920025，中 / 英）写入 menu_dlc02.msgbnd.dcx。"""
import struct

from .esdutil import ALWAYS, MENU_GROUP, hook_main_option, used_options

OPTION, TEXT, LEAVE_TEXT = 62, 79920000, 79920001
GID = 2147483556
SLOTS = 5
EQUIP_FLAG0, SAVE_FLAG0, HAS_FLAG0 = 78700, 78705, 78710
EQUIP_TEXT0, SAVE_TEXT0 = 79920011, 79920021
MENU_WAIT_CLOSE = bytes.fromhex('7b414086a64195a67a4085a64095984095a1')


def _s8(v):
    """ESD 短整数常量（-64..63）：与原版 GraceLoadouts 一致的 2 字节编码"""
    assert -64 <= v <= 63
    return bytes([v + 64, 0xA1])


def _i32(v):
    return b'\x82' + struct.pack('<i', v) + b'\xa1'


def _flag_eq1(flag):
    """GetEventFlag(flag) == 1（亮起已保存的组合栏位）"""
    return b'O\x82' + struct.pack('<i', flag) + b'\x85A\x95\xa1'


def _reg_pick(k, first=False):
    """与原版 GraceLoadouts 一致：第一条把 GetTalkListEntryResult() 存进寄存器，后续直接比较寄存器"""
    if first:
        return b'\x57\x84\xa7' + bytes([k + 64, 0x95, 0xA1])
    return b'\xaf' + bytes([k + 64, 0x95, 0xA1])


def esd(cx, groups):
    gid = GID
    while gid in groups:
        gid += 1
    used = used_options(groups, MENU_GROUP)
    option = OPTION
    while option in used:
        option += 1

    setf = lambda fl, v: {'bank': 1, 'id': 11, 'args': [_i32(fl), _s8(v)]}
    to = lambda target, ev, p=None: {'target': target, 'eval': ev, 'pass': p or [], 'sub': []}
    state = lambda entry, conds: {'entry': entry, 'exit': [], 'while': [], 'conds': conds}

    list_cmds = [{'bank': 1, 'id': 20, 'args': []}]
    for i in range(SLOTS):
        list_cmds.append({'bank': 1, 'id': 149, 'args': [_s8(1 + i), _i32(EQUIP_TEXT0 + i), _s8(-1), _s8(0), _flag_eq1(HAS_FLAG0 + i)]})
    for i in range(SLOTS):
        list_cmds.append({'bank': 1, 'id': 19, 'args': [_s8(11 + i), _i32(SAVE_TEXT0 + i), _s8(-1)]})
    list_cmds.append({'bank': 1, 'id': 19, 'args': [_i32(99), _i32(LEAVE_TEXT), _s8(-1)]})

    pick_conds = []
    for i in range(SLOTS):
        pick_conds.append(to(1, _reg_pick(1 + i, first=(i == 0)), [setf(EQUIP_FLAG0 + i, 1)]))
        pick_conds.append(to(1, _reg_pick(11 + i, first=False), [setf(SAVE_FLAG0 + i, 1)]))
    pick_conds.append(to(9, ALWAYS))

    groups[gid] = {
        0: state([], [to(1, ALWAYS)]),
        1: state(list_cmds, [to(2, ALWAYS)]),
        2: state([{'bank': 1, 'id': 140, 'args': [_s8(1)]}, {'bank': 1, 'id': 10, 'args': [_s8(1)]}],
                 [to(3, MENU_WAIT_CLOSE)]),
        3: state([], pick_conds),
        9: state([], [to(None, ALWAYS, [{'bank': 7, 'id': -1, 'args': [_s8(0)]}])]),
    }
    hook_main_option(groups, option, TEXT, gid)


def texts(cx, key):
    if key == 'zh':
        out = {TEXT: '装备组合', LEAVE_TEXT: '离去'}
        for i in range(SLOTS):
            out[EQUIP_TEXT0 + i] = '装备组合%d' % (i + 1)
            out[SAVE_TEXT0 + i] = '将当前装备存为组合%d' % (i + 1)
    else:
        out = {TEXT: 'Loadouts', LEAVE_TEXT: 'Leave'}
        for i in range(SLOTS):
            out[EQUIP_TEXT0 + i] = 'Equip Loadout %d' % (i + 1)
            out[SAVE_TEXT0 + i] = 'Save Gear to Loadout %d' % (i + 1)
    return {'EventTextForTalk': out}
