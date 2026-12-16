"""读取本整合包的 F9 导出并暂存一次性清单。页面不能指定路径。"""
import os


def inventory(dll_dir):
    path = os.path.join(dll_dir, 'dark_sell', 'inventory.txt')
    limit = 4 * 1024 * 1024
    try:
        with open(path, 'rb') as f:
            before = os.fstat(f.fileno())
            data = f.read(limit + 1)
            after = os.fstat(f.fileno())
        if len(data) > limit:
            return {'error': '库存超过 4 MiB，请检查 F9 导出。'}
        if before.st_mtime_ns != after.st_mtime_ns or len(data) != after.st_size:
            return {'error': '库存正在更新，请稍后重试。'}
        return {'text': data.decode('utf-8-sig'), 'date': int(after.st_mtime * 1000)}
    except FileNotFoundError:
        return {'error': '没有找到 inventory.txt，请在游戏中按 F9，或手动选择文件。'}
    except (OSError, UnicodeError):
        return {'error': '无法读取库存，请检查文件权限或重新按 F9。'}


def refresh(ctx, profile=''):
    """新快照自带配方。旧版只接受枚举出的格子，不按修改日期猜人。"""
    import re
    from pathlib import Path

    result = inventory(ctx.UserDllDir)
    if 'error' in result:
        return result
    try:
        with (Path(ctx.UserDllDir) / 'dark_core' / 'affixes.txt').open(encoding='utf-8-sig') as f:
            result['bases'] = [line.rstrip().split('\t') for line in f
                               if line.startswith('pbase\t') and line.count('\t') == 6]
    except (OSError, UnicodeError):
        result['bases'] = []
    if '## vault-' in result['text']:
        return result
    profiles = {}
    for mode, sub in [('单机', ''), ('联机', '联机')]:
        root = Path(ctx.RngRecordDir) / sub
        for path in root.glob('*.txt'):
            match = re.fullmatch(r'(items|ashes)_([0-9]{1,3})\.txt', path.name)
            if not match or path.is_symlink():
                continue
            try:
                with path.open('rb') as f:
                    header = f.read(4096).decode('utf-8-sig', errors='ignore')
                name = re.search(r'^name\t([^\r\n]+)', header, re.M)
                if name:
                    label = f'{mode} · 槽 {match[2]} · {name[1]}'
                    profiles.setdefault(label, []).append(path)
            except OSError:
                continue
    result['profiles'] = sorted(profiles)
    if len(profiles) == 1:
        profile = next(iter(profiles))
    if isinstance(profile, str) and profile in profiles:
        result['profile'] = profile
        result['records'] = []
        for path in profiles[profile]:
            try:
                with path.open('rb') as f:
                    stat = os.fstat(f.fileno())
                    data = f.read(4194305)
                if len(data) > 4194304 or stat.st_size != len(data):
                    raise ValueError
                text = data.decode('utf-8-sig')
                name = re.search(r'^name\t([^\r\n]+)', text, re.M)
                if not name or profile.split(' · ', 2)[-1] != name[1]:
                    raise ValueError
                result['records'].append([{'name': path.name, 'lastModified': int(stat.st_mtime * 1000)}, text])
            except (OSError, ValueError):
                return {'error': '角色配方无法读取或已变化，请重新刷新。'}
    return result


def sale_info(text):
    """只允许本次单机 F9 中的随机木箱装备。返回会话号、可选 ID 及锁定键。"""
    import re
    head = re.match(r'## sale-v1\t([0-9]+-[0-9]+)\r?\n', text)
    if not head or not text.rstrip().endswith('## end-vault'):
        raise ValueError
    chest, sep, snapshot = text.replace('\r', '').partition('## vault-v1\t0\t')
    if not sep or chest.count('## 仓库\n') != 1:
        raise ValueError
    slot, name = snapshot.split('\n', 1)[0].split('\t')
    if not slot.isdecimal() or not name or re.findall(r'^name\t(.+)$', snapshot, re.M) != [name, name]:
        raise ValueError
    locks = {int(n) for n in re.findall(r'^locked\t([0-9]+)$', chest, re.M)}
    recs = set()
    for kind, num in re.findall(r'^([wpa])\t([0-9]+)\t', snapshot, re.M):
        key = (kind, int(num))
        if key in recs:
            raise ValueError
        recs.add(key)
    valid = {}
    for line in chest.split('## 仓库\n')[1].splitlines():
        fields = line.split('\t')
        if len(fields) != 5 or fields[0] not in ('武器', '防具', '护符'):
            continue
        kind, num, qty, equipped, raw = fields
        v = int(num)
        if kind == '武器' and 240000000 <= v < 268430000:
            rec = ('w', (v-240000000)//10000)
        elif kind == '武器' and 200000000 <= v < 201570000:
            rec = ('w', 2843+(v-200000000)//10000)
        elif kind == '防具' and 30000000 <= v < 30600000 and v % 100 == 0:
            rec = ('p', (v-30000000)//100)
        elif kind == '护符' and 20000 <= v < 20600:
            rec = ('a', v-20000)
        else:
            continue
        ident = v | ('wpa'.index(rec[0]) << 28)
        if rec not in recs or equipped or qty != '数量 1' or raw != f'raw {ident:#010x}':
            continue
        if ident in valid:
            raise ValueError
        valid[ident] = (ident - ident % 100 if rec[0] == 'w' else ident) in locks
    return head[1], valid


def stage_sale(ctx, message):
    """发布一次性清单。只有游戏内确认才能结算。"""
    from pathlib import Path
    import tempfile
    folder = Path(ctx.UserDllDir) / 'dark_sell'
    try:
        token, valid = sale_info(inventory(ctx.UserDllDir).get('text', ''))
        ids = message.get('ids')
        if (message.get('token') != token or not isinstance(ids, list) or not 1 <= len(ids) <= len(valid)
                or any(type(i) is not int or i not in valid for i in ids) or len(set(ids)) != len(ids)):
            raise ValueError
        locked = [i for i in ids if valid[i]]
        if message.get('locked') != locked:
            raise ValueError
        body = '\n'.join([token, *map(str, ids)]) + '\n'
        with tempfile.NamedTemporaryFile(dir=folder, delete=False) as tmp:
            temp = Path(tmp.name)
            tmp.write(body.encode('ascii'))
        try:
            # Windows rename 不覆盖现有文件；其他系统测试用硬链接原子发布。
            dst = folder / 'vault_request.tsv'
            if os.name == 'nt':
                os.rename(temp, dst)
            else:
                os.link(temp, dst)
        finally:
            temp.unlink(missing_ok=True)
        return {'ok': True, 'message': f'已提交 {len(ids)} 件，含锁定 {len(locked)} 件。回赐福 → 暗黑重铸 → 一键出售 → 出售木箱勾选装备。'}
    except FileExistsError:
        return {'ok': False, 'message': '已有清单。请先在游戏内处理，或重新按 F9 作废。'}
    except (OSError, ValueError, TypeError):
        return {'ok': False, 'message': '清单校验或写入失败，请重新按 F9 并刷新。'}
