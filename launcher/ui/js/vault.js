// 装备库使用独立页面，避免筛选控件和启动器共用样式、快捷键。
(function () {
  const panel = document.getElementById('vaultPanel');
  const frame = document.getElementById('vaultFrame');
  document.getElementById('vaultOpen').onclick = function () {
    if (!frame.hasAttribute('src')) frame.src = 'vault.html';
    panel.showModal();
  };
  document.getElementById('vaultClose').onclick = () => panel.close();
  bridge.on(function (msg) {
    if (msg.type === 'vaultSaleResult' && frame.hasAttribute('src')) {
      frame.contentWindow.saleResult(msg);
    }
    if (msg.type === 'vaultInventory' && panel.open) {
      frame.contentWindow.receiveInventory(msg);
    }
  });
})();
