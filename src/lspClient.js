// Lightweight LSP JSON-RPC client over a WebSocket bridge.
// The language server itself must be supplied by the configured local/remote endpoint.
export class HyecodeLspClient {
  constructor(url, handlers = {}) {
    this.url = url
    this.handlers = handlers
    this.socket = null
    this.nextId = 1
    this.pending = new Map()
    this.opened = false
    this.documentVersion = 0
  }

  connect() {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(this.url)
      this.socket = socket
      socket.onopen = async () => {
        try {
          const result = await this.request('initialize', {
            processId: null,
            clientInfo: { name: 'Hyecode', version: '1.0' },
            rootUri: null,
            capabilities: {
              textDocument: {
                synchronization: { dynamicRegistration: false, didSave: true },
                completion: { completionItem: { snippetSupport: true } },
                definition: { dynamicRegistration: false },
                publishDiagnostics: { relatedInformation: true },
                documentSymbol: { hierarchicalDocumentSymbolSupport: true }
              }
            }
          })
          this.notify('initialized', {})
          this.capabilities = result?.capabilities || {}
          this.opened = true
          resolve(this.capabilities)
        } catch (error) { reject(error) }
      }
      socket.onerror = () => reject(new Error('Could not connect to the configured language server.'))
      socket.onmessage = event => this.handleMessage(event.data)
      socket.onclose = () => {
        this.opened = false
        for (const pending of this.pending.values()) pending.reject(new Error('Language server connection closed.'))
        this.pending.clear()
        this.handlers.onClose?.()
      }
    })
  }

  handleMessage(raw) {
    let message
    try { message = JSON.parse(raw) } catch { return }
    if (message.id != null && this.pending.has(message.id)) {
      const pending = this.pending.get(message.id)
      this.pending.delete(message.id)
      if (message.error) pending.reject(new Error(message.error.message || 'LSP request failed'))
      else pending.resolve(message.result)
      return
    }
    if (message.method === 'textDocument/publishDiagnostics') this.handlers.onDiagnostics?.(message.params)
    else if (message.method === 'window/logMessage' || message.method === 'window/showMessage') this.handlers.onMessage?.(message.params)
    else if (message.method === 'workspace/applyEdit') this.handlers.onWorkspaceEdit?.(message.params)
  }

  send(message) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) throw new Error('Language server is not connected.')
    this.socket.send(JSON.stringify(message))
  }

  request(method, params) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.send({ jsonrpc: '2.0', id, method, params })
    })
  }

  notify(method, params) { this.send({ jsonrpc: '2.0', method, params }) }

  openDocument(uri, languageId, text) {
    this.uri = uri
    this.languageId = languageId
    this.documentVersion = 1
    this.notify('textDocument/didOpen', { textDocument: { uri, languageId, version: this.documentVersion, text } })
  }

  changeDocument(text) {
    if (!this.opened || !this.uri) return
    this.documentVersion++
    this.notify('textDocument/didChange', {
      textDocument: { uri: this.uri, version: this.documentVersion },
      contentChanges: [{ text }]
    })
  }

  completion(position) { return this.request('textDocument/completion', { textDocument: { uri: this.uri }, position }) }
  definition(position) { return this.request('textDocument/definition', { textDocument: { uri: this.uri }, position }) }
  references(position) { return this.request('textDocument/references', { textDocument: { uri: this.uri }, position, context: { includeDeclaration: true } }) }
  documentSymbols() { return this.request('textDocument/documentSymbol', { textDocument: { uri: this.uri } }) }
  shutdown() {
    try { if (this.opened) this.notify('shutdown', null) } catch {}
    try { this.socket?.close() } catch {}
    this.socket = null
    this.opened = false
  }
}
