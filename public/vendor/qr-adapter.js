/* Adapter: expose the MIT "qrcode-generator" (Kazuhiko Arase) API as window.QR */
window.QR = (function () {
  function encode(text, ecLevel) {
    const qr = qrcode(0, ['L', 'M', 'Q', 'H'][ecLevel || 1]);
    qr.addData(text);
    qr.make();
    return {
      size: qr.getModuleCount(),
      get: (x, y) => qr.isDark(y, x)
    };
  }
  return { encode };
})();
