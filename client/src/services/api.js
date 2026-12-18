import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  }
})

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Handle auth errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || ''
    const isLoginRequest = url.includes('/login')
    if (error.response?.status === 401 && !isLoginRequest) {
      localStorage.removeItem('token')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

// Auth API
export const authAPI = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  getMe: () => api.get('/auth/me'),
  getAccessibleAccounts: () => api.get('/auth/accessible-accounts'),
  switchAccount: (targetUserId) => api.post('/auth/switch-account', { targetUserId }),
  switchBack: () => api.post('/auth/switch-back')
}

// Agents API
export const agentsAPI = {
  list: () => api.get('/agents'),
  get: (id) => api.get(`/agents/${id}`),
  create: (data) => api.post('/agents', data),
  update: (id, data) => api.put(`/agents/${id}`, data),
  moveToFolder: (id, folderId) => api.patch(`/agents/${id}/folder`, { folderId }),
  setPricing: (id, data) => api.patch(`/agents/${id}/pricing`, data),
  duplicate: (id) => api.post(`/agents/${id}/duplicate`),
  import: (agentId) => api.post('/agents/import', { agentId }),
  enableShare: (id) => api.post(`/agents/${id}/share/enable`),
  regenerateShareToken: (id) => api.post(`/agents/${id}/share/regenerate`),
  disableShare: (id) => api.post(`/agents/${id}/share/disable`),
  updateShareLimits: (id, data) => api.put(`/agents/${id}/share/limits`, data),
  delete: (id) => api.delete(`/agents/${id}`)
}

// Folders API (organize agents into per-account folders)
export const foldersAPI = {
  list: () => api.get('/folders'),
  create: (name) => api.post('/folders', { name }),
  rename: (id, name) => api.patch(`/folders/${id}`, { name }),
  delete: (id) => api.delete(`/folders/${id}`)
}

// Reports API
export const reportsAPI = {
  list: () => api.get('/reports'),
  get: (id) => api.get(`/reports/${id}`),
  create: (data) => api.post('/reports', data),
  delete: (id) => api.delete(`/reports/${id}`)
}

// Chatbots API
export const chatbotsAPI = {
  list: () => api.get('/chatbots'),
  get: (id) => api.get(`/chatbots/${id}`),
  create: (data) => api.post('/chatbots', data),
  update: (id, data) => api.put(`/chatbots/${id}`, data),
  toggle: (id) => api.post(`/chatbots/${id}/toggle`),
  import: (chatbotId) => api.post('/chatbots/import', { chatbotId }),
  enableShare: (id) => api.post(`/chatbots/${id}/share/enable`),
  regenerateShareToken: (id) => api.post(`/chatbots/${id}/share/regenerate`),
  disableShare: (id) => api.post(`/chatbots/${id}/share/disable`),
  updateShareLimits: (id, data) => api.put(`/chatbots/${id}/share/limits`, data),
  delete: (id) => api.delete(`/chatbots/${id}`),
  test: (id, message, sessionId, contactId) => api.post(`/chatbots/${id}/test`, { message, sessionId, contactId }),
  syncWorkflow: (id) => api.post(`/chatbots/${id}/sync-workflow`),
  clearMemory: (id, body = {}) => api.post(`/chatbots/${id}/clear-memory`, body),
  getFollowUpLogs: (chatbotId) => api.get('/chatbot-follow-ups/logs', { params: { chatbotId } }),
  testDbConnection: (body) => api.post('/chatbots/test-db-connection', body),
  listExecutions: (id, limit) => api.get(`/chatbots/${id}/executions`, { params: limit ? { limit } : {} }),
  getExecutionDetail: (id, executionId) => api.get(`/chatbots/${id}/executions/${executionId}`),
  getCostReport: (since) => api.get('/chatbots/cost-report', { params: since ? { since } : {} })
}

// Users/Clients API (for OWNER and AGENCY)
export const usersAPI = {
  getStats: () => api.get('/users/stats'),
  getOverview: () => api.get('/users/overview'),
  getAll: () => api.get('/users'),
  getAgencies: () => api.get('/users/agencies'),
  createAgency: (data) => api.post('/users/agencies', data),
  createWhitelabel: (data) => api.post('/users/whitelabels', data),
  getClients: (agencyId) => agencyId
    ? api.get(`/users/clients/${agencyId}`)
    : api.get('/users/clients'),
  createClient: (data) => api.post('/users/clients', data),
  updateRole: (id, role) => api.patch(`/users/${id}/role`, { role }),
  updateBilling: (id, data) => api.patch(`/users/${id}/billing`, data),
  delete: (id) => api.delete(`/users/${id}`)
}

// Twilio Credentials API (legacy — kept for backward compat)
export const twilioAPI = {
  saveCredentials: (data) => api.post('/twilio/credentials', data),
  getCredentials: () => api.get('/twilio/credentials'),
  updateCredentials: (data) => api.put('/twilio/credentials', data),
  deleteCredentials: () => api.delete('/twilio/credentials'),
  verifyCredentials: () => api.post('/twilio/credentials/verify'),
  getBalances: () => api.get('/telephony/balances')
}

// Telephony API (multi-provider: twilio, vonage, telnyx)
export const telephonyAPI = {
  saveCredentials: (data) => api.post('/telephony/credentials', data),
  getCredentials: () => api.get('/telephony/credentials'),
  updateCredentials: (id, data) => api.put(`/telephony/credentials/${id}`, data),
  deleteCredentials: (id) => api.delete(`/telephony/credentials/${id}`),
  verifyCredentials: (id) => api.post(`/telephony/credentials/${id}/verify`),
  getBalances: () => api.get('/telephony/balances')
}

// Phone Numbers API
export const phoneNumbersAPI = {
  list: () => api.get('/phone-numbers'),
  listAvailable: (credentialId) => api.get(`/phone-numbers/available/${credentialId}`),
  import: (data) => api.post('/phone-numbers/import', data),
  importSip: (data) => api.post('/phone-numbers/import-sip', data),
  importTwilio: (data) => api.post('/phone-numbers/import-twilio', data),
  assignToAgent: (id, agentId) => api.patch(`/phone-numbers/${id}/assign`, { agentId }),
  unassign: (id) => api.patch(`/phone-numbers/${id}/assign`, { agentId: null }),
  remove: (id) => api.delete(`/phone-numbers/${id}`),
  retryVapi: (id) => api.post(`/phone-numbers/${id}/retry-vapi`),
  setVapiId: (id, vapiPhoneNumberId) => api.patch(`/phone-numbers/${id}/vapi-id`, { vapiPhoneNumberId })
}

// Team Members API
export const teamMembersAPI = {
  list: () => api.get('/team-members'),
  create: (data) => api.post('/team-members', data),
  update: (id, data) => api.put(`/team-members/${id}`, data),
  delete: (id) => api.delete(`/team-members/${id}`),
  login: (data) => api.post('/team-members/login', data)
}

// Training API
export const trainingAPI = {
  createSession: (agentId) => api.post('/training/sessions', { agentId }),
  listSessions: (agentId) => api.get('/training/sessions', { params: { agentId } }),
  getSession: (id) => api.get(`/training/sessions/${id}`),
  completeSession: (id, transcript) => api.post(`/training/sessions/${id}/complete`, { transcript }),
  acceptSession: (id, changes) => api.post(`/training/sessions/${id}/accept`, changes ? { changes } : {}),
  rejectSession: (id) => api.post(`/training/sessions/${id}/reject`),
  revertSession: (id) => api.post(`/training/sessions/${id}/revert`),
}

// Agent Playbook API (training knowledge base)
export const playbookAPI = {
  list: (agentId) => api.get('/playbook', { params: { agentId } }),
  create: (data) => api.post('/playbook', data),
  update: (id, data) => api.patch(`/playbook/${id}`, data),
  remove: (id) => api.delete(`/playbook/${id}`),
}

// Calls API
export const callsAPI = {
  create: (data) => api.post('/calls', data),
  get: (id) => api.get(`/calls/${id}`),
  list: (params) => api.get('/calls', { params }),
  getAnalytics: (params) => api.get('/calls/analytics', { params }),
  getAdvancedAnalytics: (params) => api.get('/calls/analytics/advanced', { params }),
  summary: (params) => api.get('/calls/summary', { params }),
  export: (params) => api.get('/calls/export', { params, responseType: 'blob' }),
  updateOutcome: (id, outcome) => api.patch(`/calls/${id}/outcome`, { outcome })
}

// Credentials API (per-user vault for chatbot tool secrets)
export const credentialsAPI = {
  list: () => api.get('/credentials'),
  get: (id) => api.get(`/credentials/${id}`),
  create: (data) => api.post('/credentials', data),
  update: (id, data) => api.put(`/credentials/${id}`, data),
  delete: (id) => api.delete(`/credentials/${id}`),
}

// Credits API
export const creditsAPI = {
  list: () => api.get('/credits'),
  get: (userId) => api.get(`/credits/${userId}`),
  update: (userId, data) => api.post(`/credits/${userId}`, data),
  // `provider` ('stripe' | 'azul') only matters when the account offers both.
  purchase: (amount, provider) => api.post('/credits/purchase', { amount, provider }),
  // What an amount will really cost: the subtotal asked for, the governing
  // partner's tax on top, and the total the card pays. Quotes the caller's own
  // account; `forUserId` quotes another one instead, which only the OWNER or a
  // partner above that account may do (403 otherwise).
  quote: (amount, forUserId) => api.get('/credits/quote', {
    params: { amount, ...(forUserId ? { forUserId } : {}) },
  }),
  // Saved card + auto-recharge (self-service)
  setupCard: (slot) => api.post('/credits/setup-card', slot ? { slot } : {}),
  // "Agregar tarjeta AZUL con una compra mínima": AZUL saves a card only from a
  // purchase, so this opens AZUL's page for the minimum amount (credited).
  azulCard: (slot, amount) => api.post('/credits/azul-card', { ...(slot ? { slot } : {}), ...(amount ? { amount } : {}) }),
  removeCard: (slot, provider) => api.delete('/credits/card', { data: { slot, ...(provider ? { provider } : {}) } }),
  getAutoRecharge: () => api.get('/credits/auto-recharge'),
  updateAutoRecharge: (data) => api.put('/credits/auto-recharge', data),
  // `provider` picks which saved card; left out, the one auto-recharge charges.
  rechargeNow: (amount, provider) => api.post('/credits/recharge-now', { amount, ...(provider ? { provider } : {}) }),
  // Collect from an account's saved card (OWNER, or the partner above it)
  getCardStatus: (userId) => api.get(`/credits/${userId}/card`),
  // "Otros cobros": hand-made balance moves with a concept
  listAdjustments: (userId) => api.get(`/credits/${userId}/adjustments`),
  myAdjustments: () => api.get('/credits/my-adjustments'),
  createAdjustment: (userId, data) => api.post(`/credits/${userId}/adjustments`, data),
  chargeCard: (userId, amount) => api.post(`/credits/${userId}/charge-card`, { amount }),
}

// Invoices API. Everything a rendered invoice shows comes from the snapshots
// frozen on the row at issue time (`issuer`, `client`), never from live account
// data — an invoice issued in March must keep saying what it said in March.
export const invoicesAPI = {
  // Lists settled PAYMENTS, each with its invoice attached or null — an invoice
  // that was never issued is exactly the one that needs issuing, and it cannot
  // appear in a list of invoices. Returns `{ accountId, billsWithTax, payments }`
  // — `accountId` is the account the answer is ABOUT, echoed so a caller with
  // two requests in flight can drop the one that is not about its current
  // pick instead of showing one account's rows under another's name; an
  // account not under a tax-collecting partner gets `billsWithTax: false`.
  // Capped (50 by default, 200 max) with no cursor, so it is never complete.
  //
  // Lists the caller's own payments; `forUserId` lists another account's
  // instead, which is what the OWNER and an issuing partner need (their own
  // payments are not the ones to invoice). Only the OWNER or a partner above
  // that account may (403 otherwise), and `billsWithTax` then describes THAT
  // account, not the caller.
  list: (limit, forUserId) => api.get('/invoices', {
    params: { ...(limit ? { limit } : {}), ...(forUserId ? { forUserId } : {}) },
  }),
  get: (id) => api.get(`/invoices/${id}`),
  // The invoice for one payment, issued on the spot when a settlement missed
  // it. Answers 409 when the payment is not completed yet and 404 when the
  // account does not bill with tax — both expected answers, not errors.
  forPurchase: (purchaseId) => api.get(`/invoices/by-purchase/${purchaseId}`),
  // `{ url }` of the voucher pagos-azul keeps for a payment made through AZUL
  // (AZUL does not keep it). 404 for a Stripe payment or one without a result.
  voucherForPurchase: (purchaseId) => api.get(`/invoices/by-purchase/${purchaseId}/voucher`),
  // Rebuilds one invoice from TODAY's issuer profile and account, keeping its
  // number, its issue date and the payment it belongs to. The way to repair a
  // document issued while the issuer was still being set up — a wrong RNC, a
  // missing logo — without burning a second number for the same money.
  //
  // It overwrites a document somebody may already hold, so ask before calling
  // it. The server stamps `regeneratedAt` on the row and the document prints it,
  // which is what makes two copies of one number tellable apart.
  //
  // Returns `{ invoice, amountsRebuilt }`. `amountsRebuilt` false means the
  // payment behind the invoice is gone (deleted account or deleted payment), so
  // there was nothing left to recompute the amounts from and only the issuer and
  // client blocks were refreshed — the stored figures are the last record of
  // them and are left untouched rather than zeroed.
  //
  // Only the OWNER or the partner that ISSUES may (403 otherwise); the client
  // the invoice is addressed to may download it and never rewrite it.
  regenerate: (id) => api.post(`/invoices/${id}/regenerate`),
  // Emails the invoice now. Without `to`: to the client's receipt address with
  // the issuer's copy, recorded on the invoice. With `to`: only to that
  // address, as a test, recorded nowhere. Returns `{ invoice, sent }`.
  email: (id, to) => api.post(`/invoices/${id}/email`, to ? { to } : {}),
  // The PDF exactly as the email attaches it, made on the server.
  pdf: (id) => api.get(`/invoices/${id}/pdf`, { responseType: 'blob' }),
  // RAISE ONE BY HAND, with no payment behind it: an amount the issuer types
  // for a client he picks. `amount` is always the TOTAL A PAGAR — the same
  // thing the automatic path means by the amount it starts from — so
  // `applyTaxes` only decides whether the issuer's tax and retention are
  // applied to it, never what the figure itself means. With it on, the
  // document reads NETO / RETENCIÓN / TOTAL for the profile's configured
  // rates; with it off, the amount and nothing else.
  //
  // `concept` blank falls back to the plain top-up sentence, and `paidAt`
  // absent to today — the date the document prints as «Fecha:».
  //
  // The invoice comes back with `amountPaid` and `purchaseId` both null,
  // because nothing was collected through us. Only the OWNER or the partner
  // that ISSUES this client's invoices may (403), and a client whose
  // governing partner has no billing profile is refused with 409: there is no
  // numbering to spend and nothing to print as emisor.
  //
  // `profileId` (optional) raises it from another of the same issuer's
  // companies; without it, the client's own company issues it.
  //
  // `number` is optional: the correlative the issuer typed (digits only, the
  // company adds prefix and padding). Blank takes the client's next one. Each
  // company numbers each client on its OWN, and a number that client already
  // holds there is refused with 409.
  createManual: ({ userId, amount, applyTaxes, concept, paidAt, profileId, number }) =>
    api.post('/invoices/manual', { userId, amount, applyTaxes, concept, paidAt, number, ...(profileId ? { profileId } : {}) }),
  // Where one client's numbering stands under one company (the client's own
  // when `profileId` is left out): `{ next, number, prefix, padding, taken }`.
  // Read-only — nothing is spent until the invoice is created.
  nextNumber: (userId, profileId) => api.get(`/invoices/next-number/${userId}`, {
    params: profileId ? { profileId } : {},
  }),
  // Every invoice of one account, automatic and manual, newest first, plus
  // which company issues for it: `{ accountId, invoices, company:
  // { assignedProfileId, effectiveProfileId, ownerId } }`.
  history: (forUserId, limit) => api.get('/invoices/history', {
    params: { ...(forUserId ? { forUserId } : {}), ...(limit ? { limit } : {}) },
  }),
  // Which of the issuer's companies issues this client's FUTURE invoices; null = the default.
  setCompany: (userId, profileId) => api.put(`/invoices/accounts/${userId}/company`, { profileId }),
  // Where this client's invoices are emailed; '' clears it (back to its receipt address).
  setInvoiceEmail: (userId, email) => api.put(`/invoices/accounts/${userId}/invoice-email`, { email }),
}

// A partner's invoicing profile: its tax, its invoice numbering, and everything
// printed on the documents it issues. The OWNER may read and write any
// account's; a WHITELABEL or an AGENCY only its own (`userId` = its own id, from
// the Facturas page); a CLIENT none at all.
export const billingProfileAPI = {
  get: (userId) => api.get(`/billing-profile/${userId}`),
  save: (userId, data) => api.put(`/billing-profile/${userId}`, data),
  // An issuer's companies. `get` answers `{ profiles, defaultId, profile }`
  // (`profile` = the default, as before); `save` keeps editing the default.
  createCompany: (userId, data) => api.post(`/billing-profile/${userId}`, data),
  updateCompany: (userId, profileId, data) => api.put(`/billing-profile/${userId}/${profileId}`, data),
  makeDefault: (userId, profileId) => api.post(`/billing-profile/${userId}/${profileId}/default`),
  removeCompany: (userId, profileId) => api.delete(`/billing-profile/${userId}/${profileId}`),
}

// Rates API
export const ratesAPI = {
  get: () => api.get('/rates'),
  update: (data) => api.put('/rates', data),
  syncBilling: () => api.post('/rates/sync-billing')
}

// GHL Integration API
export const ghlAPI = {
  connect: (data) => api.post('/ghl/connect', data),
  getStatus: () => api.get('/ghl/status'),
  disconnect: () => api.delete('/ghl/disconnect'),
  getCalendars: () => api.get('/ghl/calendars'),
  getAuthUrl: () => api.get('/ghl/oauth/authorize'),
  getPipelines: () => api.get('/ghl/pipelines'),
  getTags: () => api.get('/ghl/tags'),
  getCustomFields: (model) => api.get('/ghl/custom-fields', { params: model ? { model } : {} }),
  getUsers: () => api.get('/ghl/users'),
  getWorkflows: () => api.get('/ghl/workflows')
}

// Calendar Integration API (multi-provider)
export const calendarAPI = {
  listIntegrations: () => api.get('/calendar/integrations'),
  getCalendars: (integrationId) => api.get(`/calendar/integrations/${integrationId}/calendars`),
  getDetails: (provider, integrationId, calendarId) =>
    api.get('/calendar/details', { params: { provider, integrationId, calendarId } }),
  connectProvider: (provider, data) => api.post(`/calendar/integrations/${provider}/connect`, data),
  disconnectIntegration: (id) => api.delete(`/calendar/integrations/${id}/disconnect`),
  getOAuthUrl: (provider) => api.get(`/calendar/oauth/${provider}/authorize`)
}

// Google Workspace API (for file pickers in ChatbotEdit)
export const googleWorkspaceAPI = {
  listSpreadsheets: (integrationId, query) =>
    api.get(`/google-workspace/integrations/${integrationId}/spreadsheets`, { params: { q: query } }),
  listDocuments: (integrationId, query) =>
    api.get(`/google-workspace/integrations/${integrationId}/documents`, { params: { q: query } }),
}

// VAPI Key Pool API (OWNER only)
export const vapiKeyPoolAPI = {
  list: () => api.get('/vapi-key-pool'),
  add: (data) => api.post('/vapi-key-pool', data),
  update: (id, data) => api.put(`/vapi-key-pool/${id}`, data),
  remove: (id) => api.delete(`/vapi-key-pool/${id}`)
}

// Prompt Generator API
export const promptGeneratorAPI = {
  generate: (data) => api.post('/prompt-generator/generate', data),
  update: (data) => api.post('/prompt-generator/update', data)
}

// Platform Settings API (OWNER only, except getVapiPublicKey)
export const platformSettingsAPI = {
  get: () => api.get('/platform-settings'),
  update: (data) => api.put('/platform-settings', data),
  getVapiPublicKey: () => api.get('/platform-settings/vapi-public-key'),
  getOpenaiBalance: () => api.get('/platform-settings/openai-balance')
}

// Account Settings API (per-account VAPI keys)
export const accountSettingsAPI = {
  getVapiKeys: () => api.get('/account-settings/vapi-keys'),
  updateVapiKeys: (data) => api.put('/account-settings/vapi-keys', data),
  getVapiPublicKey: () => api.get('/account-settings/vapi-public-key'),
  getTriggerKey: () => api.get('/account-settings/trigger-key'),
  generateTriggerKey: () => api.post('/account-settings/generate-trigger-key')
}

// Branding API
export const brandingAPI = {
  get: () => api.get('/branding'),
  // Public — resolves whitelabel branding from the request's Host header,
  // used on the login page and on app boot before falling back to the
  // logged-in user's own branding.
  getByHost: (host) => api.get('/branding/by-host', { params: { host } }),
  update: (data) => api.put('/branding', data),
  // Domains this account is branded on. Without userId they are the caller's
  // own; with one, another account's (OWNER).
  getDomains: (userId) => api.get(userId ? `/branding/domains/of/${userId}` : '/branding/domains'),
  addDomain: (host, userId) => api.post(userId ? `/branding/domains/of/${userId}` : '/branding/domains', { host }),
  removeDomain: (host, userId) =>
    api.delete(userId ? `/branding/domains/of/${userId}/${encodeURIComponent(host)}` : `/branding/domains/${encodeURIComponent(host)}`)
}

// Voices API
export const voicesAPI = {
  list: () => api.get('/voices'),
  listCustom: () => api.get('/voices/custom'),
  addCustom: (data) => api.post('/voices/custom', data),
  refreshCustom: (id) => api.patch(`/voices/custom/${id}/refresh`),
  deleteCustom: (id) => api.delete(`/voices/custom/${id}`)
}

// Tickets API
export const ticketsAPI = {
  list: (status) => api.get('/tickets', { params: status ? { status } : {} }),
  get: (id) => api.get(`/tickets/${id}`),
  create: (data) => api.post('/tickets', data),
  update: (id, data) => api.put(`/tickets/${id}`, data),
  updateStatus: (id, status) => api.patch(`/tickets/${id}/status`, { status }),
  addReply: (id, message) => api.post(`/tickets/${id}/replies`, { message }),
  delete: (id) => api.delete(`/tickets/${id}`)
}

// Pricing API (dynamic per-model/transcriber rates)
export const pricingAPI = {
  getModelRates: (forUserId) => api.get('/pricing/models', { params: forUserId ? { forUserId } : {} }),
  getTranscriberRates: (forUserId) => api.get('/pricing/transcribers', { params: forUserId ? { forUserId } : {} }),
  updateModelRates: (rates, forUserId) => api.put('/pricing/models', { rates, ...(forUserId ? { forUserId } : {}) }),
  updateTranscriberRates: (rates, forUserId) => api.put('/pricing/transcribers', { rates, ...(forUserId ? { forUserId } : {}) })
}

// Compliance API
export const complianceAPI = {
  getSettings: () => api.get('/compliance/settings'),
  updateSettings: (data) => api.put('/compliance/settings', data),
  getAuditLogs: (params) => api.get('/compliance/audit-logs', { params })
}

// Partner billing settings (OWNER): billing mode, negative-balance allowance and
// the partner's own Stripe. Stripe is always partner-owned: a partner
// set to billingMode 'own_stripe' collects every payment in its own subtree.
export const stripeAPI = {
  getPartnerConfig: (userId) => api.get(`/stripe/partner/${userId}/config`),
  setPartnerConfig: (userId, data) => api.put(`/stripe/partner/${userId}/config`, data),
  // Credit a Stripe payment whose webhook never landed (OWNER).
  reconcile: (userId, paymentIntentId) => api.post('/stripe/reconcile', { userId, paymentIntentId }),
}

// Phone-switch (OWNER curates which agents an account's number can switch between)
export const phoneSwitchAPI = {
  adminGetAgents: (userId) => api.get(`/phone-switch/admin/${userId}/agents`),
  adminSetAgents: (userId, agentIds) => api.put(`/phone-switch/admin/${userId}/agents`, { agentIds }),
  setAgentSwitchable: (agentId, enabled) => api.patch(`/phone-switch/agent/${agentId}`, { enabled }),
}

// Payments API
export const paymentsAPI = {
  // Products
  listProducts: () => api.get('/payments/products'),
  getProduct: (id) => api.get(`/payments/products/${id}`),
  createProduct: (data) => api.post('/payments/products', data),
  updateProduct: (id, data) => api.put(`/payments/products/${id}`, data),
  deleteProduct: (id) => api.delete(`/payments/products/${id}`),
  // User Products
  listUserProducts: () => api.get('/payments/user-products'),
  getUserProducts: (userId) => api.get(`/payments/user-products/${userId}`),
  assignUserProducts: (userId, data) => api.post(`/payments/user-products/${userId}`, data),
  updateUserProduct: (userId, productId, data) => api.put(`/payments/user-products/${userId}/${productId}`, data),
  removeUserProduct: (userId, productId) => api.delete(`/payments/user-products/${userId}/${productId}`),
  // Self-service
  selfUpdateProduct: (productId, data) => api.put(`/payments/my-products/${productId}`, data),
  selfCancelProduct: (productId) => api.delete(`/payments/my-products/${productId}`),
  // Catalog & Purchase
  getCatalog: () => api.get('/payments/catalog'),
  purchase: (data) => api.post('/payments/purchase', data),
  preview: (data) => api.post('/payments/preview', data),
  getTransactionHistory: (params) => api.get('/payments/transactions', { params }),
}

// Recurring Payments API
export const recurringPaymentsAPI = {
  list: () => api.get('/recurring-payments'),
  create: (data) => api.post('/recurring-payments', data),
  update: (id, data) => api.patch(`/recurring-payments/${id}`, data),
  remove: (id) => api.delete(`/recurring-payments/${id}`),
  markPaid: (id) => api.post(`/recurring-payments/${id}/mark-paid`),
  fireNow: (id) => api.post(`/recurring-payments/${id}/fire-now`),
  chargeNow: (id) => api.post(`/recurring-payments/${id}/charge-now`),
}

// Tools API (test HTTP requests via proxy)
export const toolsAPI = {
  testRequest: (data) => api.post('/tools/test-request', data)
}

// Chatbot Messages API
export const chatbotMessagesAPI = {
  list: (params) => api.get('/chatbot-messages', { params }),
  getAnalytics: (params) => api.get('/chatbot-messages/analytics', { params }),
  export: (params) => api.get('/chatbot-messages/export', { params, responseType: 'blob' }),
  get: (id) => api.get(`/chatbot-messages/${id}`)
}

// Callbacks API
export const callbackAPI = {
  list: () => api.get('/callbacks'),
  update: (id, data) => api.patch(`/callbacks/${id}`, data),
  delete: (id) => api.delete(`/callbacks/${id}`)
}

export const followUpAPI = {
  list: () => api.get('/follow-ups'),
  update: (id, data) => api.patch(`/follow-ups/${id}`, data),
  delete: (id) => api.delete(`/follow-ups/${id}`)
}

// Demo API
export const demoAPI = {
  generate: (data) => api.post('/demo/generate', data),
  getVapiKey: () => api.get('/demo/vapi-key'),
  getBranding: () => api.get('/demo/branding')
}

// Chat API (uses fetch for SSE streaming, not axios)
export const chatAPI = {
  sendMessage: async (messages, onChunk, onDone, onError) => {
    try {
      const token = localStorage.getItem('token')
      const baseURL = import.meta.env.VITE_API_URL || '/api'
      const response = await fetch(`${baseURL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ messages })
      })

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Request failed' }))
        onError(err.error || 'Request failed')
        return
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || !trimmed.startsWith('data: ')) continue
          const data = trimmed.slice(6)
          if (data === '[DONE]') {
            onDone()
            return
          }
          try {
            const parsed = JSON.parse(data)
            if (parsed.error) {
              onError(parsed.error)
              return
            }
            if (parsed.content) {
              onChunk(parsed.content)
            }
          } catch {
            // skip malformed lines
          }
        }
      }
      onDone()
    } catch (err) {
      onError(err.message || 'Network error')
    }
  }
}

// WhatsApp API
export const whatsappAPI = {
  listSessions: () => api.get('/whatsapp/sessions'),
  createSession: (sessionId) => api.post('/whatsapp/sessions', { sessionId }),
  deleteSession: (sessionId) => api.delete(`/whatsapp/sessions/${sessionId}`),
  getQR: (sessionId) => api.get(`/whatsapp/sessions/${sessionId}/qr`),
  getGroups: (sessionId) => api.get(`/whatsapp/sessions/${sessionId}/groups`),
  getMessages: (sessionId, groupId, limit = 50) =>
    api.get(`/whatsapp/sessions/${sessionId}/groups/${encodeURIComponent(groupId)}/messages`, { params: { limit } }),
  sendMessage: (sessionId, groupId, body) =>
    api.post(`/whatsapp/sessions/${sessionId}/groups/${encodeURIComponent(groupId)}/messages`, { body }),
  getDwyGroups: (sessionId) => api.get(`/whatsapp/sessions/${sessionId}/dwy-groups`),
  linkGroup: (data) => api.post('/whatsapp/link-group', data),
}

// Portal API (public, no auth interceptor)
const portalAxios = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' }
})

export const portalAPI = {
  getClient: (token) => portalAxios.get(`/portal/${token}`),
  getSession: (token, sessionId) => portalAxios.get(`/portal/${token}/sessions/${sessionId}`),
  getMessages: (token, sessionId) => portalAxios.get(`/portal/${token}/messages/${sessionId}`),
  generateToken: (clientId) => api.post(`/portal/generate/${clientId}`),
}

// Budgets ("bolsillos") carved from an account's main balance.
export const budgetsAPI = {
  get: (userId) => api.get(`/budgets/panel/${userId}`),
  create: (userId, name) => api.post(`/budgets/panel/${userId}`, { name }),
  transfer: (userId, budgetId, data) => api.post(`/budgets/panel/${userId}/${budgetId}/transfer`, data),
  archive: (userId, budgetId) => api.post(`/budgets/panel/${userId}/${budgetId}/archive`),
  // Money asked for a budget, waiting on a decision. The inbox holds every
  // request the logged-in user may decide, across the accounts below them.
  requests: (status) => api.get('/budgets/panel/requests', { params: status ? { status } : {} }),
  approve: (id, data) => api.post(`/budgets/panel/requests/${id}/approve`, data || {}),
  reject: (id, note) => api.post(`/budgets/panel/requests/${id}/reject`, { note }),
}

// What an account costs to run, charged to its balance once a month. Only the
// OWNER or the partner above an account may price it.
export const infraCostAPI = {
  list: () => api.get('/infra-cost'),
  mine: () => api.get('/infra-cost/me'),
  set: (userId, data) => api.put(`/infra-cost/${userId}`, data),
  chargeNow: (userId) => api.post(`/infra-cost/${userId}/charge-now`),
}

// Floating notices for the logged-in account. Other apps read the same list
// over the API with the account's clientId + apiKey.
export const notificationsAPI = {
  list: (unread) => api.get('/notifications/panel', { params: unread ? { unread: 1 } : {} }),
  markRead: (id) => api.post(`/notifications/panel/${id || 'all'}/read`),
}

// Monthly statements for an account (OWNER / partner side).
export const billingPeriodsAPI = {
  list: (userId) => api.get(`/billing-periods/${userId}`),
  detail: (userId, periodId) => api.get(`/billing-periods/${userId}/${periodId}`),
  rangeReport: (userId, from, to) => api.get(`/billing-periods/${userId}/report`, { params: { from, to } }),
  logs: (userId, start, end) => api.get(`/billing-periods/${userId}/logs`, { params: { start, end } }),
  cyclePlan: (userId) => api.get(`/billing-periods/${userId}/cycle`),
  updateCycle: (userId, data) => api.put(`/billing-periods/${userId}/cycle`, data),
  runCycle: (userId) => api.post(`/billing-periods/${userId}/cycle/run`),
  charge: (userId, periodId) => api.post(`/billing-periods/${userId}/${periodId}/charge`),
  markPaid: (userId, periodId, note) => api.post(`/billing-periods/${userId}/${periodId}/mark-paid`, { note }),
}

// Public payment page (per-client link / embed). Uses the interceptor-free
// instance: nobody is logged in there, and a 401 must not bounce to /login.
export const payAPI = {
  getBilling: (token) => portalAxios.get(`/pay/${token}`),
  // What an amount will really cost on the public pages. Same shape as
  // creditsAPI.quote, but the account comes from the token in the URL — nobody
  // is logged in here.
  quote: (token, amount) => portalAxios.get(`/pay/${token}/quote`, { params: { amount } }),
  // No amount: the server charges the whole outstanding balance.
  checkout: (token, provider) => portalAxios.post(`/pay/${token}/checkout`, { provider }),
  saveCard: (token) => portalAxios.post(`/pay/${token}/save-card`),
  // Stripe returns a sessionId; AZUL returns the NEBO purchase id (`compra`).
  confirm: (token, sessionId, purchaseId) => portalAxios.post(`/pay/${token}/confirm`, { sessionId, purchaseId }),
  // Admin side (authenticated): issue or rotate an account's link.
  getLink: (userId) => api.get(`/pay/admin/${userId}/link`),
  createLink: (userId, rotate = false) => api.post(`/pay/admin/${userId}/link`, { rotate }),
  // The key that lets someone approve budget requests from the wallet page.
  // Empty clears it, which turns approving there off.
  setApprovalKey: (userId, key) => api.put(`/pay/admin/${userId}/approval-key`, { key }),

  // The wallet: the same token, showing what is owed, the balance, a top-up,
  // the budgets and the money asked for them.
  getWallet: (token) => portalAxios.get(`/pay/${token}/wallet`),
  topUp: (token, amount, provider) => portalAxios.post(`/pay/${token}/top-up`, { amount, provider }),
  requestBudget: (token, data) => portalAxios.post(`/pay/${token}/requests`, data),
  approveRequest: (token, id, data) => portalAxios.post(`/pay/${token}/requests/${id}/approve`, data),
}

export default api
