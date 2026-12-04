// node build.js : inlines src/engine.js and src/ui.js into src/shell.html -> index.html
const fs = require('fs'), path = require('path');
const d = p => path.join(__dirname, p);
let html = fs.readFileSync(d('src/shell.html'), 'utf8');
const engine = fs.readFileSync(d('src/engine.js'), 'utf8').replace(/\nif \(typeof module[^\n]*\n?$/, '\n');
const ui = fs.readFileSync(d('src/ui.js'), 'utf8');
html = html.replace('/*ENGINE*/', () => engine.trim()).replace('/*UI*/', () => ui.trim());
fs.writeFileSync(d('index.html'), html);
console.log('index.html', Buffer.byteLength(html), 'bytes');
