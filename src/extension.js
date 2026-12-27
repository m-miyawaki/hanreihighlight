'use strict';
const vscode = require('vscode');
const { parse } = require('./outline');

const MAX_TEXT = 30;
const clip = s => (s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) + '…' : s);

function toSymbols(document, nodes) {
    return nodes.map(n => {
        const kind = n.kind === 'part' ? vscode.SymbolKind.Class
            : n.kind === 'bracket' ? vscode.SymbolKind.String
                : vscode.SymbolKind.Function;
        const symbol = new vscode.DocumentSymbol(
            n.text ? `${n.label}　${clip(n.text)}` : n.label, '', kind,
            new vscode.Range(n.line, 0, n.endLine, document.lineAt(n.endLine).text.length),
            document.lineAt(n.line).range,
        );
        symbol.children = toSymbols(document, n.children);
        return symbol;
    });
}

function activate(context) {
    context.subscriptions.push(vscode.languages.registerDocumentSymbolProvider({ language: 'plaintext' }, {
        provideDocumentSymbols(document) {
            return toSymbols(document, parse(document.getText().split(/\r\n|\r|\n/)));
        },
    }, { label: '判例' }));
}

module.exports = { activate, deactivate() {} };
