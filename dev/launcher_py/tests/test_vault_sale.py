"""在副本里验证清单、确认分支和菜单文字，不进行结算。"""
import os
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from harness import fake_env, LAUNCHER
from dfl.vault import stage_sale

sys.path.insert(0, str(Path(LAUNCHER) / 'reroll'))
from sc import sell


class VaultSale(unittest.TestCase):
    def test_request(self):
        with TemporaryDirectory() as tmp, patch.dict(os.environ, fake_env(tmp)):
            ctx = SimpleNamespace(UserDllDir=tmp)
            folder = Path(tmp) / 'dark_sell'
            folder.mkdir()
            inv = folder / 'inventory.txt'
            request = folder / 'vault_request.tsv'
            text = ('## sale-v1\t2-3\nlocked\t240000000\n## 背包\n## 仓库\n'
                    '武器\t240000001\t数量 1\t\traw 0x0e4e1c01\n'
                    '## vault-v1\t0\t0\t甲\n## items\nname\t甲\nw\t0\t3\t1000000\n'
                    '## ashes\nname\t甲\n## end-vault\n')
            inv.write_text(text, encoding='utf8')
            msg = dict(token='2-3', ids=[240000001], locked=[240000001])
            for bad in [dict(token='expired'), dict(ids=[]), dict(ids=[240000001]*2),
                        dict(ids=[123]), dict(locked=[])]:
                self.assertFalse(stage_sale(ctx, {**msg, **bad})['ok'])
                self.assertFalse(request.exists())
            inv.write_text(text.replace('vault-v1\t0', 'vault-v1\t1'), encoding='utf8')
            self.assertFalse(stage_sale(ctx, msg)['ok'])
            inv.write_text(text, encoding='utf8')
            self.assertTrue(stage_sale(ctx, msg)['ok'])
            self.assertFalse(stage_sale(ctx, msg)['ok'])
            self.assertEqual(request.read_bytes(), b'2-3\n240000001\n')

    def test_menu(self):
        cx = SimpleNamespace(S={}, root=1)
        parts = dict(add_cmd={}, conf_call={}, yes_eval=b'y', no_eval=b'n', ret={}, gid=2)
        groups = {}
        with patch.object(sell, 'menu_parts', return_value=parts):
            sell.esd(cx, groups)
        states = groups[2]
        targets = lambda i: [c['target'] for c in states[i]['conds']]
        self.assertEqual(targets(1)[-3:], [224, 600, 9])
        self.assertEqual(targets(602), [603, 609])
        self.assertEqual(targets(603), [604, 605])
        self.assertEqual(targets(604), [606, 609])
        self.assertEqual(targets(609), [0])
        self.assertEqual(states[605]['entry'][1]['args'][1], sell.i32(0))
        self.assertEqual(states[606]['entry'][1]['args'][1], sell.i32(1))
        for key in ['zh','en']:
            text = sell.texts(cx,key)['EventTextForTalk']
            self.assertIn('#SP',text[sell.V_WARN])
            self.assertIn('#SP',text[sell.V_ASK])
            self.assertIn('#SO',text[sell.DISCARD_DESC_TEXT])


if __name__ == '__main__':
    unittest.main()
