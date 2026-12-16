"""在临时整合包中验证 F9 快照读取，不访问玩家目录。"""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from harness import fake_env
from dfl.vault import inventory, refresh
from types import SimpleNamespace


class VaultTest(unittest.TestCase):
    def test_refresh(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, fake_env(tmp)):
            dll = Path(tmp) / 'dll'
            root = Path(tmp) / '角色记录'
            ctx = SimpleNamespace(UserDllDir=dll, RngRecordDir=root)
            inv = dll / 'dark_sell' / 'inventory.txt'
            inv.parent.mkdir(parents=True)
            inv.write_text('## 仓库\n', encoding='utf-8')
            (root / '联机').mkdir(parents=True)
            for prefix in ('items', 'ashes'):
                (root / (prefix + '_0.txt')).write_text('name\t甲\n', encoding='utf-8')
            self.assertEqual(len(refresh(ctx)['records']), 2)
            (root / '联机' / 'items_0.txt').write_text('name\t乙\n', encoding='utf-8')
            self.assertNotIn('records', refresh(ctx, '../items_0.txt'))
            self.assertEqual(len(refresh(ctx)['profiles']), 2)
            self.assertEqual(len(refresh(ctx, '联机 · 槽 0 · 乙')['records']), 1)
            inv.write_text('## 仓库\n## vault-unavailable\n', encoding='utf-8')
            self.assertNotIn('profiles', refresh(ctx))

    def test_inventory(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, fake_env(tmp)):
            dll = Path(tmp) / 'dll'
            path = dll / 'dark_sell' / 'inventory.txt'
            path.parent.mkdir(parents=True)
            self.assertIn('error', inventory(dll))
            path.write_bytes(b'\xff')
            self.assertIn('error', inventory(dll))
            path.write_bytes(b'x' * (4194304 + 1))
            self.assertIn('error', inventory(dll))
            data = '## 仓库\n护符\t9000\n'.encode('utf-8-sig')
            path.write_bytes(data)
            result = inventory(dll)
            self.assertEqual(result['text'], data.decode('utf-8-sig'))
            self.assertGreater(result['date'], 0)
            self.assertEqual(path.read_bytes(), data)


if __name__ == '__main__':
    unittest.main()
