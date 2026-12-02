import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { ghlAPI, calendarAPI, teamMembersAPI, platformSettingsAPI, accountSettingsAPI, brandingAPI, vapiKeyPoolAPI, complianceAPI, paymentsAPI } from '../../services/api'
import { useLanguage } from '../../context/LanguageContext'
import PricingSettings from './PricingSettings'
import { applyBranding, DEFAULT_BRAND_NAME, DEFAULT_BRAND_TAGLINE } from '../../utils/hostBranding'

const ROLES = {
  OWNER: 'OWNER',
  WHITELABEL: 'WHITELABEL',
  AGENCY: 'AGENCY',
  CLIENT: 'CLIENT'
}

const TEAM_ROLES = {
  ADMIN: 'admin',
  USER: 'user'
}

// Settings menu items
const SETTINGS_ITEMS = [
  {
    id: 'team',
    label: 'settings.teamAccess',
    description: 'settings.teamAccessDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
      </svg>
    ),
    roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT]
  },
  {
    id: 'calendars',
    label: 'settings.calendars',
    description: 'settings.calendarsDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
    roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT]
  },
  {
    id: 'api-keys',
    label: 'settings.apiKeys',
    description: 'settings.apiKeysDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
      </svg>
    ),
    roles: [ROLES.OWNER]
  },
  {
    id: 'billing',
    label: 'settings.billing',
    description: 'settings.billingDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
      </svg>
    ),
    roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY]
  },
  {
    id: 'branding',
    label: 'settings.branding',
    description: 'settings.brandingDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
      </svg>
    ),
    roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY]
  },
  {
    id: 'vapi-pool',
    label: 'settings.vapiPool',
    description: 'settings.vapiPoolDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      </svg>
    ),
    roles: [ROLES.OWNER]
  },
  {
    id: 'webhooks',
    label: 'settings.webhooks',
    description: 'settings.webhooksDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
      </svg>
    ),
    roles: [ROLES.OWNER]
  },
  {
    id: 'slack',
    label: 'settings.slack',
    description: 'settings.slackDesc',
    icon: (
      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
        <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.27 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.163 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.163 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.163 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.27a2.527 2.527 0 0 1-2.52-2.523 2.527 2.527 0 0 1 2.52-2.52h6.315A2.528 2.528 0 0 1 24 15.163a2.528 2.528 0 0 1-2.522 2.523h-6.315z"/>
      </svg>
    ),
    roles: [ROLES.OWNER]
  },
  {
    id: 'compliance',
    label: 'settings.compliance',
    description: 'settings.complianceDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
    roles: [ROLES.OWNER]
  },
  {
    id: 'account',
    label: 'settings.account',
    description: 'settings.accountDesc',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
    roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT]
  }
]

export default function Settings() {
  const [searchParams] = useSearchParams()
  const { user } = useAuth()
  const { t } = useLanguage()
  const tabParam = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(tabParam === 'ghl' ? 'calendars' : (tabParam || 'team'))
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  const isOwner = user?.role === ROLES.OWNER

  // Filter menu items based on user role
  const visibleItems = SETTINGS_ITEMS.filter(item =>
    item.roles.includes(user?.role)
  )

  const activeItem = visibleItems.find(item => item.id === activeTab)

  return (
    <div className="flex flex-col lg:flex-row gap-6 min-h-[calc(100vh-200px)]">
      {/* Mobile: Dropdown selector */}
      <div className="lg:hidden">
        <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-4">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            {t('settings.title')}
          </label>
          <div className="relative">
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value)}
              className="w-full px-4 py-3 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 appearance-none cursor-pointer"
            >
              {visibleItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(item.label)}
                </option>
              ))}
            </select>
            <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>
          {activeItem && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">{t(activeItem.description)}</p>
          )}
        </div>
      </div>

      {/* Desktop: Settings Sidebar */}
      <div className={`hidden lg:block flex-shrink-0 transition-all duration-300 ${sidebarCollapsed ? 'w-16' : 'w-72'}`}>
        <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border overflow-hidden sticky top-6">
          <div className={`flex items-center justify-between border-b border-gray-200 dark:border-dark-border ${sidebarCollapsed ? 'p-2' : 'p-4'}`}>
            {!sidebarCollapsed && (
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{t('settings.title')}</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{t('settings.manageAccount')}</p>
              </div>
            )}
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className={`p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-dark-hover transition-colors ${sidebarCollapsed ? 'mx-auto' : ''}`}
              title={sidebarCollapsed ? t('settings.expandSidebar') : t('settings.collapseSidebar')}
            >
              <svg className={`w-5 h-5 transition-transform duration-300 ${sidebarCollapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
            </button>
          </div>
          <nav className="p-2">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                title={sidebarCollapsed ? t(item.label) : undefined}
                className={`w-full flex items-start gap-3 p-3 rounded-lg text-left transition-colors ${
                  activeTab === item.id
                    ? 'bg-primary-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400'
                    : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-dark-hover'
                } ${sidebarCollapsed ? 'justify-center' : ''}`}
              >
                <div className={`${sidebarCollapsed ? '' : 'mt-0.5'} ${activeTab === item.id ? 'text-primary-500' : 'text-gray-400'}`}>
                  {item.icon}
                </div>
                {!sidebarCollapsed && (
                  <div>
                    <div className={`font-medium text-sm ${activeTab === item.id ? 'text-primary-600 dark:text-primary-400' : ''}`}>
                      {t(item.label)}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      {t(item.description)}
                    </div>
                  </div>
                )}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {/* Settings Content */}
      <div className="flex-1 min-w-0">
        {activeTab === 'team' && <TeamAccessTab />}
        {activeTab === 'calendars' && <CalendarsTab />}
        {activeTab === 'ghl' && <CalendarsTab />}
        {activeTab === 'api-keys' && <APIKeysTab />}
        {activeTab === 'billing' && <BillingTab />}
        {activeTab === 'branding' && <BrandingTab />}
        {activeTab === 'vapi-pool' && isOwner && <VapiKeyPoolTab />}
        {activeTab === 'webhooks' && isOwner && <WebhooksTab />}
        {activeTab === 'slack' && isOwner && <SlackTab />}
        {activeTab === 'compliance' && isOwner && <ComplianceTab />}
        {activeTab === 'account' && <AccountTab />}
      </div>
    </div>
  )
}

// Billing Tab
function BillingTab() {
  return (
    <div className="space-y-6">
      <PricingSettings />
    </div>
  )
}

// Load Credits Section (used inside AccountTab)
function LoadCreditsSection({ t }) {
  return (
    <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">{t('settings.loadCredits')}</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">{t('settings.loadCreditsDesc')}</p>
      <div className="text-center py-4">
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('settings.contactAdminCredits') || 'To add credits, please contact your administrator.'}</p>
      </div>
    </div>
  )
}

// Account Tab
function AccountTab() {
  const { user, isTeamMember, teamMember } = useAuth()
  const { t } = useLanguage()
  const isOwner = user?.role === ROLES.OWNER
  // Roles that get their own trigger API key for /api/call/trigger and other
  // platform webhooks. OWNER manages keys via the API Keys tab; everyone else
  // (WHITELABEL / AGENCY / CLIENT) generates a per-account key here.
  const canHaveTriggerKey = user?.role === ROLES.WHITELABEL || user?.role === ROLES.AGENCY || user?.role === ROLES.CLIENT

  // Trigger API key state (for CLIENT/AGENCY inline display)
  const [triggerLoading, setTriggerLoading] = useState(true)
  const [triggerGenerating, setTriggerGenerating] = useState(false)
  const [hasTriggerKey, setHasTriggerKey] = useState(false)
  const [maskedTriggerKey, setMaskedTriggerKey] = useState('')
  const [newTriggerKey, setNewTriggerKey] = useState('')
  const [triggerError, setTriggerError] = useState('')
  const [triggerSuccess, setTriggerSuccess] = useState('')

  // My Products state (for CLIENT)
  const [catalogData, setCatalogData] = useState({ products: [], userProducts: [] })
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [selectedCycles, setSelectedCycles] = useState({}) // { productId: billingCycle }
  const [purchaseSuccess, setPurchaseSuccess] = useState('')
  const [purchaseError, setPurchaseError] = useState('')
  const [editingProduct, setEditingProduct] = useState(null) // userProduct being edited
  const [editCycle, setEditCycle] = useState('')
  const [updatingProduct, setUpdatingProduct] = useState(false)
  const [cancellingProductId, setCancellingProductId] = useState(null)

  // Credit loading state

  const canEditKeys = !isTeamMember || teamMember?.teamRole === 'admin'

  useEffect(() => {
    if (canHaveTriggerKey && canEditKeys) {
      fetchTriggerKey()
    } else {
      setTriggerLoading(false)
    }
    if (user?.role === ROLES.CLIENT) {
      fetchCatalog()
    } else {
      setCatalogLoading(false)
    }
  }, [])

  const fetchTriggerKey = async () => {
    setTriggerLoading(true)
    try {
      const { data } = await accountSettingsAPI.getTriggerKey()
      setHasTriggerKey(data.hasTriggerKey)
      setMaskedTriggerKey(data.triggerApiKey || '')
    } catch (err) {
      // silently fail
    } finally {
      setTriggerLoading(false)
    }
  }

  const handleGenerateTriggerKey = async () => {
    if (hasTriggerKey && !confirm(t('settings.triggerKeyReplaceConfirm'))) return
    setTriggerGenerating(true)
    setNewTriggerKey('')
    setTriggerError('')
    setTriggerSuccess('')
    try {
      const { data } = await accountSettingsAPI.generateTriggerKey()
      setNewTriggerKey(data.triggerApiKey)
      setHasTriggerKey(true)
      setMaskedTriggerKey('')
      setTriggerSuccess(t('settings.triggerKeyGenerated'))
      setTimeout(() => setTriggerSuccess(''), 5000)
    } catch (err) {
      setTriggerError(err.response?.data?.error || 'Failed to generate trigger key')
    } finally {
      setTriggerGenerating(false)
    }
  }

  const fetchCatalog = async () => {
    setCatalogLoading(true)
    try {
      const { data } = await paymentsAPI.getCatalog()
      setCatalogData(data)
    } catch (err) {
      console.error('Failed to fetch catalog:', err)
    } finally {
      setCatalogLoading(false)
    }
  }

  const ownedProductIds = new Set(catalogData.userProducts.map(up => up.productId))
  const availableProducts = catalogData.products.filter(p => !ownedProductIds.has(p.id))

  const setProductCycle = (productId, cycle) => {
    setSelectedCycles(prev => ({ ...prev, [productId]: cycle }))
  }

  const handleUpdateProduct = async () => {
    if (!editingProduct) return
    setUpdatingProduct(true)
    try {
      await paymentsAPI.selfUpdateProduct(editingProduct.productId, { billingCycle: editCycle })
      setEditingProduct(null)
      fetchCatalog()
    } catch (err) {
      console.error('Update failed:', err)
    } finally {
      setUpdatingProduct(false)
    }
  }

  const handleCancelProduct = async (productId) => {
    if (!confirm(t('payments.confirmCancelProduct'))) return
    setCancellingProductId(productId)
    try {
      await paymentsAPI.selfCancelProduct(productId)
      fetchCatalog()
    } catch (err) {
      console.error('Cancel failed:', err)
    } finally {
      setCancellingProductId(null)
    }
  }

  const getBillingCycleLabel = (cycle) => {
    switch (cycle) {
      case 'monthly': return t('payments.monthly')
      case 'quarterly': return t('payments.quarterly')
      case 'annual': return t('payments.annual')
      case 'lifetime': return t('payments.lifetime')
      default: return cycle
    }
  }

  const formatCurrency = (amount) => `$${parseFloat(amount || 0).toFixed(2)}`

  return (
    <div className="space-y-6">
      {/* Account Info */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">{t('settings.accountInfo')}</h2>

        <div className="flex items-center gap-4 mb-6">
          <div className="w-16 h-16 rounded-full bg-primary-600 flex items-center justify-center text-white text-2xl font-medium">
            {(user?.name || user?.email)?.[0]?.toUpperCase() || 'U'}
          </div>
          <div>
            <div className="text-lg font-semibold text-gray-900 dark:text-white">{user?.name || t('settings.unnamedUser')}</div>
            <div className="text-sm text-gray-500 dark:text-gray-400">{user?.email}</div>
            <span className={`inline-block mt-1 px-2 py-0.5 text-xs font-medium rounded-full ${
              user?.role === ROLES.OWNER
                ? 'bg-purple-500/20 text-purple-400'
                : user?.role === ROLES.AGENCY
                  ? 'bg-blue-500/20 text-blue-400'
                  : 'bg-green-500/20 text-green-400'
            }`}>
              {user?.role}
            </span>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex justify-between py-3 border-b border-gray-200 dark:border-dark-border">
            <span className="text-sm text-gray-500 dark:text-gray-400">{t('settings.accountId')}</span>
            <span className="text-sm font-mono text-gray-900 dark:text-white">{user?.id}</span>
          </div>
          <div className="flex justify-between py-3 border-b border-gray-200 dark:border-dark-border">
            <span className="text-sm text-gray-500 dark:text-gray-400">{t('settings.memberSince')}</span>
            <span className="text-sm text-gray-900 dark:text-white">
              {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'N/A'}
            </span>
          </div>
          <div className="flex justify-between py-3">
            <span className="text-sm text-gray-500 dark:text-gray-400">{t('settings.creditsBalance')}</span>
            <span className="text-sm font-medium text-green-500">${(user?.vapiCredits ?? 0).toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Load Credits */}
      <LoadCreditsSection t={t} />

      {/* My Products (CLIENT only) */}
      {user?.role === ROLES.CLIENT && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{t('settings.myProductsTitle')}</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 mb-6">{t('settings.myProductsSubtitle')}</p>

            {catalogLoading ? (
              <div className="animate-pulse space-y-4">
                <div className="h-6 bg-gray-200 dark:bg-dark-hover rounded w-1/3"></div>
                <div className="h-32 bg-gray-200 dark:bg-dark-hover rounded"></div>
              </div>
            ) : catalogData.userProducts.length === 0 ? (
              <div className="text-center py-8">
                <svg className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
                <h3 className="text-base font-medium text-gray-900 dark:text-white mb-1">{t('settings.noProductsAssigned')}</h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">{t('settings.noProductsAssignedDesc')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {catalogData.userProducts.map(up => {
                  const slug = up.product?.slug
                  const iconColors = {
                    chatbots: 'from-blue-500 to-blue-600',
                    voicebots: 'from-purple-500 to-purple-600',
                    crm: 'from-emerald-500 to-emerald-600',
                    'agent-generator': 'from-orange-500 to-orange-600',
                  }
                  const icons = {
                    chatbots: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />,
                    voicebots: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />,
                    crm: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />,
                    'agent-generator': <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />,
                  }
                  return (
                    <div key={up.id} className="relative overflow-hidden bg-white dark:bg-dark-hover rounded-xl border border-gray-200 dark:border-dark-border shadow-sm hover:shadow-md transition-shadow">
                      <div className={`h-1.5 bg-gradient-to-r ${iconColors[slug] || 'from-gray-400 to-gray-500'}`} />
                      <div className="p-5">
                        <div className="flex items-start gap-3 mb-4">
                          <div className={`w-10 h-10 rounded-lg bg-gradient-to-br ${iconColors[slug] || 'from-gray-400 to-gray-500'} flex items-center justify-center flex-shrink-0`}>
                            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              {icons[slug] || <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />}
                            </svg>
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="font-semibold text-gray-900 dark:text-white">{up.product?.name}</h3>
                            <span className={`inline-block mt-1 px-2 py-0.5 text-xs font-medium rounded-full ${
                              up.status === 'active'
                                ? 'bg-green-100 text-green-800 dark:bg-green-500/10 dark:text-green-400'
                                : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-500/10 dark:text-yellow-400'
                            }`}>
                              {up.status?.charAt(0).toUpperCase() + up.status?.slice(1)}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-baseline gap-1 mb-3">
                          <span className="text-2xl font-bold text-gray-900 dark:text-white">{formatCurrency(up.amount)}</span>
                          <span className="text-sm text-gray-500 dark:text-gray-400">/ {getBillingCycleLabel(up.billingCycle).toLowerCase()}</span>
                        </div>
                        <div className="space-y-2 text-sm">
                          {up.discountApplied > 0 && (
                            <div className="flex items-center gap-1.5 text-green-600 dark:text-green-400">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>
                              <span>{up.discountApplied}% {t('payments.bundleDiscount').toLowerCase()}</span>
                            </div>
                          )}
                          {up.nextPaymentDate && (
                            <div className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                              <span>{t('payments.nextPaymentDate')}: {new Date(up.nextPaymentDate).toLocaleDateString()}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex gap-2 mt-4 pt-3 border-t border-gray-200 dark:border-dark-border">
                          <button
                            onClick={() => { setEditingProduct(up); setEditCycle(up.billingCycle) }}
                            className="flex-1 px-3 py-2 text-xs font-medium rounded-lg bg-gray-100 dark:bg-dark-bg text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors flex items-center justify-center gap-1.5"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                            {t('payments.changePlan')}
                          </button>
                          <button
                            onClick={() => handleCancelProduct(up.productId)}
                            disabled={cancellingProductId === up.productId}
                            className="flex-1 px-3 py-2 text-xs font-medium rounded-lg bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
                          >
                            {cancellingProductId === up.productId ? (
                              <svg className="animate-spin w-3.5 h-3.5" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                            ) : (
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                            )}
                            {t('payments.cancelProduct')}
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Product Catalog */}
          {!catalogLoading && availableProducts.length > 0 && (
            <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{t('settings.browseCatalog')}</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 mb-6">{t('settings.browseCatalogDesc')}</p>

              {purchaseSuccess && (
                <div className="mb-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400 p-3 rounded-lg text-sm">
                  {purchaseSuccess}
                </div>
              )}
              {purchaseError && (
                <div className="mb-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 p-3 rounded-lg text-sm">
                  {purchaseError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                {availableProducts.map(product => {
                  const cycle = selectedCycles[product.id] || 'monthly'
                  const slug = product.slug
                  const iconColors = {
                    chatbots: 'from-blue-500 to-blue-600',
                    voicebots: 'from-purple-500 to-purple-600',
                    crm: 'from-emerald-500 to-emerald-600',
                    'agent-generator': 'from-orange-500 to-orange-600',
                  }
                  const iconBgLight = {
                    chatbots: 'bg-blue-50 dark:bg-blue-500/10',
                    voicebots: 'bg-purple-50 dark:bg-purple-500/10',
                    crm: 'bg-emerald-50 dark:bg-emerald-500/10',
                    'agent-generator': 'bg-orange-50 dark:bg-orange-500/10',
                  }
                  const iconTextColor = {
                    chatbots: 'text-blue-600 dark:text-blue-400',
                    voicebots: 'text-purple-600 dark:text-purple-400',
                    crm: 'text-emerald-600 dark:text-emerald-400',
                    'agent-generator': 'text-orange-600 dark:text-orange-400',
                  }
                  const icons = {
                    chatbots: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />,
                    voicebots: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />,
                    crm: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />,
                    'agent-generator': <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />,
                  }
                  const comingSoon = slug === 'chatbots'
                  const currentPrice = cycle === 'quarterly' ? product.quarterlyPrice : cycle === 'annual' ? product.annualPrice : cycle === 'lifetime' ? product.lifetimePrice : product.monthlyPrice

                  return (
                    <div
                      key={product.id}
                      className={`relative rounded-xl border-2 transition-all duration-200 overflow-hidden ${
                        comingSoon
                          ? 'border-gray-200 dark:border-dark-border opacity-75 cursor-default'
                          : 'border-gray-200 dark:border-dark-border hover:border-gray-300 dark:hover:border-gray-600 hover:shadow-md'
                      }`}
                    >
                      {comingSoon && (
                        <div className="absolute top-3 right-3 px-2.5 py-1 bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 text-xs font-bold rounded-full">
                          {t('payments.comingSoon')}
                        </div>
                      )}
                      <div className="p-5">
                        <div className={`w-12 h-12 rounded-xl ${iconBgLight[slug] || 'bg-gray-100 dark:bg-gray-700'} flex items-center justify-center mb-4`}>
                          <svg className={`w-6 h-6 ${iconTextColor[slug] || 'text-gray-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            {icons[slug] || <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />}
                          </svg>
                        </div>
                        <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-1">{product.name}</h3>
                        {product.description && (
                          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{product.description}</p>
                        )}
                        {comingSoon ? (
                          <div className="text-center py-3">
                            <p className="text-sm font-medium text-amber-600 dark:text-amber-400">{t('payments.comingSoonDesc')}</p>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-baseline gap-1 mb-4">
                              <span className="text-2xl font-bold text-gray-900 dark:text-white">{formatCurrency(currentPrice)}</span>
                              <span className="text-sm text-gray-500 dark:text-gray-400">/ {getBillingCycleLabel(cycle).toLowerCase()}</span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 mb-4">
                              {['monthly', 'quarterly', 'annual', 'lifetime'].map(c => {
                                const price = c === 'quarterly' ? product.quarterlyPrice : c === 'annual' ? product.annualPrice : c === 'lifetime' ? product.lifetimePrice : product.monthlyPrice
                                const isSelected = cycle === c
                                return (
                                  <button
                                    key={c}
                                    onClick={() => setProductCycle(product.id, c)}
                                    className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                      isSelected
                                        ? 'bg-primary-500 text-white'
                                        : 'bg-gray-100 dark:bg-dark-hover text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                                    }`}
                                  >
                                    <div>{getBillingCycleLabel(c)}</div>
                                    <div className={`font-bold ${isSelected ? 'text-white' : 'text-gray-900 dark:text-white'}`}>{formatCurrency(price)}</div>
                                  </button>
                                )
                              })}
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">{t('settings.contactAdminCredits') || 'Contact your administrator to subscribe.'}</p>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Change Plan Modal */}
      {editingProduct && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setEditingProduct(null)}>
          <div className="bg-white dark:bg-dark-card rounded-2xl border border-gray-200 dark:border-dark-border shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t('payments.changePlan')}</h3>
                <button onClick={() => setEditingProduct(null)} className="p-1 hover:bg-gray-100 dark:hover:bg-dark-hover rounded-lg transition-colors">
                  <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">{editingProduct.product?.name}</p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mb-5">{t('payments.changePlanDesc')}</p>
              <div className="space-y-2">
                {['monthly', 'quarterly', 'annual', 'lifetime'].map(cycle => {
                  const product = editingProduct.product
                  const price = cycle === 'quarterly' ? product?.quarterlyPrice : cycle === 'annual' ? product?.annualPrice : cycle === 'lifetime' ? product?.lifetimePrice : product?.monthlyPrice
                  const isCurrentPlan = editingProduct.billingCycle === cycle
                  const isSelected = editCycle === cycle
                  return (
                    <button
                      key={cycle}
                      onClick={() => setEditCycle(cycle)}
                      className={`w-full flex items-center justify-between p-3.5 rounded-xl border-2 transition-all ${
                        isSelected
                          ? 'border-primary-500 bg-primary-50 dark:bg-primary-500/10'
                          : 'border-gray-200 dark:border-dark-border hover:border-gray-300 dark:hover:border-gray-600'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${isSelected ? 'border-primary-500' : 'border-gray-300 dark:border-gray-600'}`}>
                          {isSelected && <div className="w-2 h-2 rounded-full bg-primary-500" />}
                        </div>
                        <div className="text-left">
                          <span className="text-sm font-medium text-gray-900 dark:text-white">{getBillingCycleLabel(cycle)}</span>
                          {isCurrentPlan && (
                            <span className="ml-2 text-xs bg-gray-200 dark:bg-dark-hover text-gray-600 dark:text-gray-400 px-1.5 py-0.5 rounded">{t('payments.currentPlan')}</span>
                          )}
                        </div>
                      </div>
                      <span className="text-sm font-bold text-gray-900 dark:text-white">{formatCurrency(price)}</span>
                    </button>
                  )
                })}
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setEditingProduct(null)}
                  className="flex-1 px-4 py-2.5 text-sm font-medium rounded-xl border border-gray-300 dark:border-dark-border text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-dark-hover transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  onClick={handleUpdateProduct}
                  disabled={updatingProduct || editCycle === editingProduct.billingCycle}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold rounded-xl bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50 transition-colors"
                >
                  {updatingProduct ? t('common.updating') : t('payments.updatePlan')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Trigger API Key (WHITELABEL / AGENCY / CLIENT) */}
      {canHaveTriggerKey && canEditKeys && (
        <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('settings.triggerApiKey')}</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-4">{t('settings.triggerApiKeyDesc')}</p>

          {triggerError && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-2 rounded-lg text-sm mb-3">{triggerError}</div>
          )}
          {triggerSuccess && (
            <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-2 rounded-lg text-sm mb-3">{triggerSuccess}</div>
          )}

          {triggerLoading ? (
            <div className="flex justify-center py-4">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-gray-500"></div>
            </div>
          ) : (
            <>
              {hasTriggerKey && !newTriggerKey && maskedTriggerKey && (
                <div className="flex items-center justify-between p-2.5 bg-gray-50 dark:bg-[#16181c] rounded-lg border border-gray-200 dark:border-gray-700/30 mb-3">
                  <span className="text-xs font-mono text-gray-500 dark:text-gray-500">{maskedTriggerKey}</span>
                  <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-green-500/15 text-green-400">Active</span>
                </div>
              )}

              {newTriggerKey && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg mb-3">
                  <p className="text-xs font-medium text-amber-400 mb-2">{t('settings.triggerKeyCopyWarning')}</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs font-mono text-gray-300 bg-[#1a1c20] px-3 py-2 rounded break-all select-all">{newTriggerKey}</code>
                    <button onClick={() => navigator.clipboard.writeText(newTriggerKey)} className="px-3 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-500 text-xs font-medium flex-shrink-0">
                      {t('common.copy')}
                    </button>
                  </div>
                </div>
              )}

              <button
                onClick={handleGenerateTriggerKey}
                disabled={triggerGenerating}
                className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-500 disabled:opacity-50 text-sm font-medium transition-colors"
              >
                {triggerGenerating ? t('common.generating') : hasTriggerKey ? t('settings.regenerateTriggerKey') : t('settings.generateTriggerKey')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// Branding Tab
function BrandingTab() {
  const { user, refreshUser } = useAuth()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [branding, setBranding] = useState({
    companyName: '',
    companyLogo: '',
    companyIcon: '',
    companyTagline: '',
    creditsLabel: ''
  })
  const [canEdit, setCanEdit] = useState(false)
  const [inheritedFrom, setInheritedFrom] = useState(null)

  useEffect(() => {
    fetchBranding()
  }, [])

  const fetchBranding = async () => {
    setLoading(true)
    try {
      const { data } = await brandingAPI.get()
      setBranding({
        companyName: data.companyName || '',
        companyLogo: data.companyLogo || '',
        companyIcon: data.companyIcon || '',
        companyTagline: data.companyTagline || '',
        creditsLabel: data.creditsLabel || ''
      })
      setCanEdit(data.canEdit)
      setInheritedFrom(data.inheritedFrom || null)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load branding')
    } finally {
      setLoading(false)
    }
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setSaving(true)

    try {
      const { data } = await brandingAPI.update(branding)
      setBranding({
        companyName: data.companyName || '',
        companyLogo: data.companyLogo || '',
        companyIcon: data.companyIcon || '',
        companyTagline: data.companyTagline || '',
        creditsLabel: data.creditsLabel || ''
      })
      // The tab title and icon follow this brand on its own domains, so show
      // the change straight away instead of only after a reload.
      applyBranding({ ...data, companyIcon: data.companyIcon || data.companyLogo })
      setSuccess('Branding updated successfully')
      if (refreshUser) refreshUser()
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update branding')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Branding</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Customize your platform appearance with your company logo and name.
        </p>
      </div>

      {!canEdit && (
        <div className="bg-yellow-50 dark:bg-yellow-500/10 border border-yellow-200 dark:border-yellow-500/30 rounded-lg p-4">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-yellow-500 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="text-sm font-medium text-yellow-700 dark:text-yellow-400">View Only</p>
              <p className="text-sm text-yellow-600 dark:text-yellow-300 mt-1">
                {inheritedFrom === 'agency'
                  ? 'This branding is set by your agency. Contact them to make changes.'
                  : 'Only account owners and agencies can customize branding.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Preview */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <h3 className="text-md font-semibold text-gray-900 dark:text-white mb-4">Preview</h3>
        <div className="bg-gray-100 dark:bg-dark-hover rounded-lg p-4 max-w-xs">
          <div className="flex items-center gap-3">
            {branding.companyLogo ? (
              <img
                src={branding.companyLogo}
                alt="Company logo"
                className="w-10 h-10 rounded-lg object-contain bg-white"
                onError={(e) => { e.target.style.display = 'none' }}
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-primary-600 flex items-center justify-center text-white font-bold text-lg">
                {(branding.companyName || 'A')[0].toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-lg font-bold text-primary-600 dark:text-primary-400">
                {branding.companyName || DEFAULT_BRAND_NAME}
              </h1>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {branding.companyTagline || DEFAULT_BRAND_TAGLINE}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSave} className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <h3 className="text-md font-semibold text-gray-900 dark:text-white mb-4">Settings</h3>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Company Name
            </label>
            <input
              type="text"
              value={branding.companyName}
              onChange={(e) => setBranding({ ...branding, companyName: e.target.value })}
              disabled={!canEdit}
              placeholder={DEFAULT_BRAND_NAME}
              className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Tagline
            </label>
            <input
              type="text"
              value={branding.companyTagline}
              onChange={(e) => setBranding({ ...branding, companyTagline: e.target.value })}
              disabled={!canEdit}
              placeholder={DEFAULT_BRAND_TAGLINE}
              className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Nombre de los créditos
            </label>
            <input
              type="text"
              value={branding.creditsLabel}
              onChange={(e) => setBranding({ ...branding, creditsLabel: e.target.value })}
              disabled={!canEdit}
              placeholder="Créditos"
              className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Cómo se llaman los créditos en toda tu marca y las cuentas bajo ti (ej. "Nebos"). En blanco = "Créditos".
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Logo URL
            </label>
            <input
              type="url"
              value={branding.companyLogo}
              onChange={(e) => setBranding({ ...branding, companyLogo: e.target.value })}
              disabled={!canEdit}
              placeholder="https://example.com/logo.png"
              className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Enter a URL to your company logo. Recommended size: 40x40px or larger square image.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Icono (pestaña del navegador y miniatura al compartir)
            </label>
            <input
              type="url"
              value={branding.companyIcon}
              onChange={(e) => setBranding({ ...branding, companyIcon: e.target.value })}
              disabled={!canEdit}
              placeholder="https://example.com/icono.png"
              className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Imagen cuadrada (256x256 o más). Es lo que se ve en la pestaña del navegador y cuando alguien comparte el link de tus dominios. En blanco se usa el logo.
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="mt-6">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}
      </form>

      {canEdit && <LoginDomainsCard />}
    </div>
  )
}

// The domains this brand answers on. A partner can run several (its own
// domain and a panel domain); each one shows this brand's name, logo and icon
// on the login and in the browser tab.
function LoginDomainsCard() {
  const [domains, setDomains] = useState([])
  const [host, setHost] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { load() }, [])

  const load = async () => {
    try {
      const { data } = await brandingAPI.getDomains()
      setDomains(data.domains || [])
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudieron cargar los dominios')
    } finally {
      setLoading(false)
    }
  }

  const add = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const { data } = await brandingAPI.addDomain(host)
      setDomains(data.domains || [])
      setHost('')
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo agregar el dominio')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (h) => {
    if (!window.confirm(`¿Quitar ${h}? El login en ese dominio dejará de mostrar tu marca.`)) return
    setError('')
    setBusy(true)
    try {
      const { data } = await brandingAPI.removeDomain(h)
      setDomains(data.domains || [])
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo quitar el dominio')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
      <h3 className="text-md font-semibold text-gray-900 dark:text-white">Dominios de tu marca</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 mb-4">
        En estos dominios el login, el nombre de la pestaña, el icono y la miniatura al compartir el link muestran tu marca.
        El dominio debe estar apuntado al servicio antes de agregarlo aquí.
      </p>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm mb-4">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-sm text-gray-500 dark:text-gray-400">Cargando…</div>
      ) : (
        <div className="space-y-2 mb-4">
          {domains.length === 0 && (
            <div className="text-sm text-gray-500 dark:text-gray-400">Todavía no tienes dominios propios.</div>
          )}
          {domains.map((d) => (
            <div key={d.host} className="flex items-center justify-between gap-3 px-3 py-2 bg-gray-50 dark:bg-dark-hover rounded-lg">
              <span className="text-sm text-gray-900 dark:text-white break-all">{d.host}</span>
              <button
                onClick={() => remove(d.host)}
                disabled={busy}
                className="text-xs text-red-500 hover:text-red-600 disabled:opacity-50"
              >
                Quitar
              </button>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={add} className="flex gap-2">
        <input
          type="text"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="panel.tudominio.com"
          className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
        <button
          type="submit"
          disabled={busy || !host.trim()}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
        >
          Agregar
        </button>
      </form>
    </div>
  )
}

// Team Access Tab
function TeamAccessTab() {
  const { isTeamMember, teamMember } = useAuth()
  const [members, setMembers] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editingMember, setEditingMember] = useState(null)
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    name: '',
    teamRole: TEAM_ROLES.USER
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    fetchMembers()
  }, [])

  const fetchMembers = async () => {
    setLoading(true)
    try {
      const response = await teamMembersAPI.list()
      setMembers(response.data.teamMembers)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load team members')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setSaving(true)

    try {
      if (editingMember) {
        const updateData = { name: formData.name, teamRole: formData.teamRole }
        if (formData.password) {
          updateData.password = formData.password
        }
        await teamMembersAPI.update(editingMember.id, updateData)
        setSuccess('Team member updated successfully')
      } else {
        await teamMembersAPI.create(formData)
        setSuccess('Team member created successfully')
      }
      setShowModal(false)
      setEditingMember(null)
      setFormData({ email: '', password: '', name: '', teamRole: TEAM_ROLES.USER })
      await fetchMembers()
    } catch (err) {
      setError(err.response?.data?.error || 'Operation failed')
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = (member) => {
    setEditingMember(member)
    setFormData({
      email: member.email,
      password: '',
      name: member.name || '',
      teamRole: member.teamRole
    })
    setError('')
    setShowModal(true)
  }

  const handleToggleActive = async (member) => {
    try {
      await teamMembersAPI.update(member.id, { isActive: !member.isActive })
      setSuccess(`Team member ${member.isActive ? 'deactivated' : 'activated'}`)
      await fetchMembers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update status')
    }
  }

  const handleDelete = async (member) => {
    if (!confirm(`Are you sure you want to delete ${member.name || member.email}? This cannot be undone.`)) {
      return
    }

    try {
      await teamMembersAPI.delete(member.id)
      setSuccess('Team member deleted')
      await fetchMembers()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete team member')
    }
  }

  const getRoleBadgeColor = (role) => {
    return role === TEAM_ROLES.ADMIN
      ? 'bg-purple-500/20 text-purple-400 border-purple-500/30'
      : 'bg-blue-500/20 text-blue-400 border-blue-500/30'
  }

  if (isTeamMember && teamMember?.teamRole !== TEAM_ROLES.ADMIN) {
    return (
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center gap-3 text-yellow-500">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <p className="text-sm">
            You are logged in as a team member ({teamMember?.teamRole}).
            Only account owners and admin team members can manage team access.
          </p>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Team Access</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Create team members who can access your account with different permission levels.
            </p>
          </div>
          <button
            onClick={() => {
              setEditingMember(null)
              setFormData({ email: '', password: '', name: '', teamRole: TEAM_ROLES.USER })
              setError('')
              setShowModal(true)
            }}
            className="w-full sm:w-auto px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors flex items-center justify-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Member
          </button>
        </div>
      </div>

      {/* Team Members List */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border overflow-hidden">
        {members.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-16 h-16 bg-gray-100 dark:bg-dark-hover rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            </div>
            <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">No Team Members Yet</h3>
            <p className="text-gray-500 dark:text-gray-400 mb-4">
              Add team members to give others access to your account.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-dark-border">
            {members.map((member) => (
              <div key={member.id} className="p-4 hover:bg-gray-50 dark:hover:bg-dark-hover">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  {/* Member Info */}
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-primary-600 flex items-center justify-center text-white font-medium flex-shrink-0">
                      {(member.name || member.email)[0].toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-gray-900 dark:text-white truncate">{member.name || 'Unnamed'}</div>
                      <div className="text-sm text-gray-500 dark:text-gray-400 truncate">{member.email}</div>
                    </div>
                  </div>

                  {/* Badges and Actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 ml-13 sm:ml-0">
                    {/* Badges */}
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-1 text-xs font-medium rounded-full border ${getRoleBadgeColor(member.teamRole)}`}>
                        {member.teamRole}
                      </span>
                      <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                        member.isActive ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'
                      }`}>
                        {member.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-3 sm:gap-2">
                      <button onClick={() => handleEdit(member)} className="text-primary-500 hover:text-primary-600 text-sm">
                        Edit
                      </button>
                      <button
                        onClick={() => handleToggleActive(member)}
                        className={`text-sm ${member.isActive ? 'text-yellow-500 hover:text-yellow-600' : 'text-green-500 hover:text-green-600'}`}
                      >
                        {member.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button onClick={() => handleDelete(member)} className="text-red-500 hover:text-red-600 text-sm">
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-dark-card rounded-xl shadow-xl max-w-md w-full border border-gray-200 dark:border-dark-border">
            <div className="p-6 border-b border-gray-200 dark:border-dark-border flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                {editingMember ? 'Edit Team Member' : 'Add Team Member'}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email *</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  disabled={!!editingMember}
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
                  required={!editingMember}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  {editingMember ? 'New Password (leave blank to keep current)' : 'Password *'}
                </label>
                <input
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                  required={!editingMember}
                  minLength={6}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Role *</label>
                <select
                  value={formData.teamRole}
                  onChange={(e) => setFormData({ ...formData, teamRole: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value={TEAM_ROLES.USER}>User - Limited access</option>
                  <option value={TEAM_ROLES.ADMIN}>Admin - Full access</option>
                </select>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 px-4 py-2 border border-gray-300 dark:border-dark-border rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-dark-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingMember ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

// Calendars Tab (Multi-Provider)
function CalendarsTab() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [integrations, setIntegrations] = useState([])
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [calcomApiKey, setCalcomApiKey] = useState('')
  const [savingCalcom, setSavingCalcom] = useState(false)

  // GHL state
  const [ghlStatus, setGhlStatus] = useState(null)
  const [ghlConnectMode, setGhlConnectMode] = useState('bearer') // 'bearer' only
  const [ghlBearerToken, setGhlBearerToken] = useState('')
  const [ghlLocationId, setGhlLocationId] = useState('')
  const [showLocationId, setShowLocationId] = useState(false)
  const [savingGhlBearer, setSavingGhlBearer] = useState(false)

  const PROVIDERS = [
    { id: 'google', name: 'Google Calendar', type: 'oauth', multiAccount: true, color: 'blue',
      description: 'Connect your Google Calendar to check availability and book appointments.' },
    { id: 'ghl', name: 'GoHighLevel', type: 'legacy', multiAccount: true, color: 'green',
      description: 'Connect your GoHighLevel account for calendar booking features.' },
    { id: 'calendly', name: 'Calendly', type: 'oauth', multiAccount: false, color: 'blue',
      description: 'Connect Calendly to use your event types for scheduling.' },
    { id: 'hubspot', name: 'HubSpot', type: 'oauth', multiAccount: false, color: 'orange',
      description: 'Connect HubSpot meetings for scheduling and booking.' },
    { id: 'calcom', name: 'Cal.com', type: 'apikey', multiAccount: false, color: 'purple',
      description: 'Connect Cal.com with your API key for scheduling.' }
  ]

  useEffect(() => {
    const calendarConnected = searchParams.get('calendar_connected')
    const calendarError = searchParams.get('calendar_error')
    const ghlConnected = searchParams.get('ghl_connected')
    const ghlError = searchParams.get('ghl_error')

    if (calendarConnected) setSuccess(`${calendarConnected} connected successfully!`)
    if (calendarError) setError(decodeURIComponent(calendarError))
    if (ghlConnected === 'true') setSuccess('GoHighLevel connected successfully!')
    if (ghlError) setError(decodeURIComponent(ghlError))

    if (calendarConnected || calendarError || ghlConnected || ghlError) {
      const newParams = new URLSearchParams(searchParams)
      newParams.delete('calendar_connected')
      newParams.delete('calendar_error')
      newParams.delete('ghl_connected')
      newParams.delete('ghl_error')
      setSearchParams(newParams, { replace: true })
    }

    fetchData()
  }, [])

  const fetchData = async () => {
    setLoading(true)
    try {
      const [integrationsRes, ghlRes] = await Promise.all([
        calendarAPI.listIntegrations().catch(() => ({ data: { integrations: [] } })),
        ghlAPI.getStatus().catch(() => ({ data: null }))
      ])
      setIntegrations(integrationsRes.data.integrations || [])
      setGhlStatus(ghlRes.data)
    } catch (err) {
      setError('Failed to load integrations')
    } finally {
      setLoading(false)
    }
  }

  const handleOAuthConnect = async (providerId) => {
    setError('')
    setConnecting(providerId)
    try {
      const response = await calendarAPI.getOAuthUrl(providerId)
      window.location.href = response.data.authorizationUrl
    } catch (err) {
      setError(err.response?.data?.error || `Failed to start ${providerId} OAuth flow`)
      setConnecting('')
    }
  }

  const handleGHLBearerConnect = async () => {
    if (!ghlBearerToken.trim()) return
    setError('')
    setSavingGhlBearer(true)
    try {
      const payload = { privateToken: ghlBearerToken.trim() }
      if (showLocationId && ghlLocationId.trim()) {
        payload.locationId = ghlLocationId.trim()
      }
      await calendarAPI.connectProvider('ghl', payload)
      setSuccess('GoHighLevel connected successfully!')
      setGhlBearerToken('')
      setGhlLocationId('')
      setShowLocationId(false)
      await fetchData()
    } catch (err) {
      const errData = err.response?.data
      if (errData?.needsLocationId) {
        setShowLocationId(true)
        setError(errData.error)
      } else {
        setError(errData?.error || 'Failed to connect GoHighLevel')
      }
    } finally {
      setSavingGhlBearer(false)
    }
  }

  const handleCalcomConnect = async () => {
    if (!calcomApiKey.trim()) return
    setError('')
    setSavingCalcom(true)
    try {
      await calendarAPI.connectProvider('calcom', { apiKey: calcomApiKey.trim() })
      setSuccess('Cal.com connected successfully!')
      setCalcomApiKey('')
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to connect Cal.com')
    } finally {
      setSavingCalcom(false)
    }
  }

  const handleDisconnect = async (integration) => {
    if (!confirm(`Are you sure you want to disconnect ${integration.accountLabel || integration.provider}?`)) return
    setError('')
    try {
      await calendarAPI.disconnectIntegration(integration.id)
      setSuccess(`${integration.accountLabel || integration.provider} disconnected`)
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to disconnect')
    }
  }

  const handleGHLDisconnect = async () => {
    if (!confirm('Disconnect GoHighLevel? Calendar features will stop working for agents using GHL.')) return
    try {
      await ghlAPI.disconnect()
      setSuccess('GoHighLevel disconnected')
      await fetchData()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to disconnect GHL')
    }
  }

  const getProviderIntegrations = (providerId) => {
    return integrations.filter(i => i.provider === providerId && i.isConnected)
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Calendar Integrations</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Connect your calendar providers to enable booking features in your AI agents.
        </p>
      </div>

      {/* GoHighLevel */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-3">
              <h3 className="text-md font-semibold text-gray-900 dark:text-white">GoHighLevel</h3>
              {(ghlStatus?.isConnected || getProviderIntegrations('ghl').length > 0) && (
                <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-green-500/20 text-green-400">
                  {(ghlStatus?.isConnected ? 1 : 0) + getProviderIntegrations('ghl').length} Connected
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Connect your GoHighLevel accounts for calendar booking features.
            </p>
          </div>
        </div>

        {/* Connected accounts list */}
        {(ghlStatus?.isConnected || getProviderIntegrations('ghl').length > 0) && (
          <div className="space-y-2 mb-4">
            {/* Legacy GHLIntegration account */}
            {ghlStatus?.isConnected && (
              <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span className="text-sm text-green-700 dark:text-green-300">
                    {ghlStatus.locationName || 'GoHighLevel'}
                    {ghlStatus.connectionType === 'legacy' && <span className="text-yellow-600 ml-1">(PIT)</span>}
                  </span>
                </div>
                <button onClick={handleGHLDisconnect} className="text-xs text-red-500 hover:text-red-600">Disconnect</button>
              </div>
            )}
            {/* CalendarIntegration GHL accounts */}
            {getProviderIntegrations('ghl').map(integration => {
              const meta = integration.metadata ? JSON.parse(integration.metadata) : {}
              return (
                <div key={integration.id} className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="text-sm text-green-700 dark:text-green-300">
                      {integration.accountLabel || integration.externalAccountId}
                      {meta.connectionType === 'bearer' && <span className="text-yellow-600 ml-1">(PIT)</span>}
                    </span>
                  </div>
                  <button onClick={() => handleDisconnect(integration)} className="text-xs text-red-500 hover:text-red-600">Disconnect</button>
                </div>
              )
            })}
          </div>
        )}

        {/* Add account controls */}
        <div className="space-y-4">
          <div className="space-y-3">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Paste your Private Integration Token from GHL Settings &gt; Integrations &gt; Private Integrations.
            </p>
            <input
              type="password"
              value={ghlBearerToken}
              onChange={(e) => setGhlBearerToken(e.target.value)}
              placeholder="pit-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="w-full px-3 py-2 bg-white dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400"
            />
            <input
              type="text"
              value={ghlLocationId}
              onChange={(e) => setGhlLocationId(e.target.value)}
              placeholder="Location ID"
              className="w-full px-3 py-2 bg-white dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400"
            />
            <button
              onClick={handleGHLBearerConnect}
              disabled={savingGhlBearer || !ghlBearerToken.trim() || !ghlLocationId.trim()}
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm flex items-center gap-2"
            >
              {savingGhlBearer ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  Connecting...
                </>
              ) : (
                (ghlStatus?.isConnected || getProviderIntegrations('ghl').length > 0) ? 'Add Another GHL Account' : 'Connect with Bearer Token'
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Google Calendar */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-3">
              <svg className="w-6 h-6 flex-shrink-0" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              <h3 className="text-md font-semibold text-gray-900 dark:text-white">Google Calendar</h3>
              {getProviderIntegrations('google').length > 0 && (
                <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-green-500/20 text-green-400">
                  {getProviderIntegrations('google').length} Connected
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 ml-9">
              Connect your Google Calendar to check availability and book appointments.
            </p>
          </div>
        </div>

        {/* Connected accounts */}
        {getProviderIntegrations('google').length > 0 && (
          <div className="space-y-2 mb-4">
            {getProviderIntegrations('google').map(integration => (
              <div key={integration.id} className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                <div className="flex items-center gap-2">
                  <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  <span className="text-sm text-green-700 dark:text-green-300">{integration.accountLabel || integration.externalAccountId}</span>
                </div>
                <button onClick={() => handleDisconnect(integration)} className="text-xs text-red-500 hover:text-red-600">Disconnect</button>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={() => handleOAuthConnect('google')}
          disabled={connecting === 'google'}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm flex items-center gap-2"
        >
          {connecting === 'google' ? (
            <>
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              Redirecting...
            </>
          ) : (
            getProviderIntegrations('google').length > 0 ? 'Add Another Google Account' : 'Connect Google Calendar'
          )}
        </button>
      </div>

      {/* Calendly - Coming Soon */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6 opacity-60">
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-3">
              <svg className="w-6 h-6 flex-shrink-0" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="11" fill="#006BFF"/>
                <path d="M15.9 9.2c-.4-.7-1-1.2-1.7-1.5-.7-.3-1.5-.4-2.3-.2-.8.1-1.5.5-2 1.1-.6.6-.9 1.3-1 2.1-.1.8.1 1.6.4 2.3.4.7 1 1.2 1.7 1.5.7.3 1.5.4 2.3.2.5-.1 1-.3 1.4-.6l1.3 1.3c-.7.5-1.4.9-2.3 1.1-1.1.2-2.2.1-3.2-.4s-1.8-1.2-2.3-2.2c-.5-1-.7-2.1-.5-3.2.2-1.1.7-2 1.5-2.8.8-.8 1.7-1.3 2.8-1.5 1.1-.2 2.2 0 3.2.5s1.7 1.3 2.2 2.3l-1.5.7z" fill="white"/>
              </svg>
              <h3 className="text-md font-semibold text-gray-900 dark:text-white">Calendly</h3>
              <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400">Coming Soon</span>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Connect Calendly to use your event types for scheduling.
            </p>
          </div>
        </div>
        <div className="text-center py-2">
          <p className="text-sm text-gray-400 dark:text-gray-500">This integration will be available soon.</p>
        </div>
      </div>

      {/* HubSpot - Coming Soon */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6 opacity-60">
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-3">
              <svg className="w-6 h-6 flex-shrink-0" viewBox="0 0 24 24" fill="none">
                <path d="M17.5 8.2V5.8c.6-.3 1-.9 1-1.6 0-1-.8-1.8-1.8-1.8s-1.8.8-1.8 1.8c0 .7.4 1.3 1 1.6v2.4c-.9.2-1.7.6-2.3 1.2L7.5 5.3c0-.1.1-.3.1-.4 0-1.1-.9-2-2-2s-2 .9-2 2 .9 2 2 2c.4 0 .7-.1 1-.3l5.9 4c-.4.7-.6 1.5-.6 2.4 0 1.1.4 2.2 1.1 3l-1.3 1.3c-.2-.1-.4-.1-.6-.1-.8 0-1.5.7-1.5 1.5s.7 1.5 1.5 1.5 1.5-.7 1.5-1.5c0-.2 0-.4-.1-.6l1.3-1.3c.8.7 1.9 1.1 3 1.1 2.6 0 4.7-2.1 4.7-4.7 0-2.3-1.7-4.2-3.9-4.6zm-.7 7.5c-1.6 0-2.9-1.3-2.9-2.9s1.3-2.9 2.9-2.9 2.9 1.3 2.9 2.9-1.3 2.9-2.9 2.9z" fill="#FF7A59"/>
              </svg>
              <h3 className="text-md font-semibold text-gray-900 dark:text-white">HubSpot</h3>
              <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400">Coming Soon</span>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Connect HubSpot meetings for scheduling and booking.
            </p>
          </div>
        </div>
        <div className="text-center py-2">
          <p className="text-sm text-gray-400 dark:text-gray-500">This integration will be available soon.</p>
        </div>
      </div>

      {/* Outlook - Coming Soon */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6 opacity-60">
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-3">
              <svg className="w-6 h-6 flex-shrink-0" viewBox="0 0 24 24" fill="none">
                <rect width="24" height="24" rx="3" fill="#0078D4"/>
                <path d="M13.5 4v7.5H20V7.5L16.75 4H13.5z" fill="#28A8EA"/>
                <path d="M13.5 11.5H20V16l-3.25 3.5H13.5V11.5z" fill="#0364B8"/>
                <path d="M13.5 11.5H20l-6.5 8V11.5z" fill="#0078D4"/>
                <path d="M4 7l5.5-2.5L14 7v10l-4.5 2.5L4 17V7z" fill="#0078D4"/>
                <path d="M7.25 10.2c.55-.85 1.5-1.2 2.35-.95.85.25 1.4 1.05 1.4 1.95 0 .9-.55 1.7-1.4 1.95-.85.25-1.8-.1-2.35-.95" stroke="white" strokeWidth="1.2" fill="none"/>
              </svg>
              <h3 className="text-md font-semibold text-gray-900 dark:text-white">Outlook Calendar</h3>
              <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400">Coming Soon</span>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Connect your Outlook or Microsoft 365 calendar for scheduling.
            </p>
          </div>
        </div>
        <div className="text-center py-2">
          <p className="text-sm text-gray-400 dark:text-gray-500">This integration will be available soon.</p>
        </div>
      </div>

      {/* Cal.com - Coming Soon */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6 opacity-60">
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-3">
              <svg className="w-6 h-6 flex-shrink-0" viewBox="0 0 24 24" fill="none">
                <rect width="24" height="24" rx="4" fill="#111827"/>
                <path d="M6 9.5C6 7.01 8.01 5 10.5 5h3C15.99 5 18 7.01 18 9.5v5c0 2.49-2.01 4.5-4.5 4.5h-3C8.01 19 6 16.99 6 14.5v-5z" stroke="white" strokeWidth="2"/>
              </svg>
              <h3 className="text-md font-semibold text-gray-900 dark:text-white">Cal.com</h3>
              <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400">Coming Soon</span>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Connect Cal.com with your API key for scheduling.
            </p>
          </div>
        </div>
        <div className="text-center py-2">
          <p className="text-sm text-gray-400 dark:text-gray-500">This integration will be available soon.</p>
        </div>
      </div>
    </div>
  )
}

// GHL Integration Tab (kept for backward compatibility)
function GHLIntegrationTab() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    const ghlConnected = searchParams.get('ghl_connected')
    const ghlError = searchParams.get('ghl_error')

    if (ghlConnected === 'true') {
      setSuccess('GoHighLevel connected successfully!')
    }
    if (ghlError) {
      setError(decodeURIComponent(ghlError))
    }

    if (ghlConnected || ghlError) {
      const newParams = new URLSearchParams(searchParams)
      newParams.delete('ghl_connected')
      newParams.delete('ghl_error')
      setSearchParams(newParams, { replace: true })
    }

    fetchStatus()
  }, [])

  const fetchStatus = async () => {
    setLoading(true)
    try {
      const response = await ghlAPI.getStatus()
      setStatus(response.data)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to fetch integration status')
    } finally {
      setLoading(false)
    }
  }

  const handleDisconnect = async () => {
    if (!confirm('Are you sure you want to disconnect GoHighLevel? Calendar features will stop working for your agents.')) {
      return
    }

    try {
      await ghlAPI.disconnect()
      setSuccess('GoHighLevel disconnected successfully')
      setStatus({ isConnected: false, connectionType: null, locationId: null, locationName: null })
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to disconnect')
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">GoHighLevel Integration</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Connect your GoHighLevel account to enable calendar booking features in your AI agents.
            </p>
          </div>
          {status?.isConnected && (
            <span className="px-3 py-1 bg-green-500/20 text-green-400 text-sm font-medium rounded-full">
              Connected
            </span>
          )}
        </div>
      </div>

      {status?.isConnected ? (
        <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
          <h3 className="text-md font-semibold text-gray-900 dark:text-white mb-4">Connection Details</h3>

          <div className="space-y-4">
            <div className="flex items-center justify-between py-3 border-b border-gray-200 dark:border-dark-border">
              <div>
                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Location</p>
                <p className="text-sm text-gray-500 dark:text-gray-400">{status.locationName || 'Unknown'}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Location ID</p>
                <p className="text-sm text-gray-500 dark:text-gray-400 font-mono">{status.locationId}</p>
              </div>
            </div>


            <button
              onClick={handleDisconnect}
              className="w-full px-4 py-2 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
            >
              Disconnect GoHighLevel
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
          <h3 className="text-md font-semibold text-gray-900 dark:text-white mb-4">Connect Your Account</h3>

          <div className="bg-gray-50 dark:bg-dark-hover rounded-lg p-4">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Go to the Calendars tab to connect your GoHighLevel account using a Bearer Token (PIT).
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

// API Keys Tab - Account VAPI Keys + Platform Keys (OWNER only)
function APIKeysTab() {
  const { user, isTeamMember, teamMember } = useAuth()
  const { t } = useLanguage()
  const isOwner = user?.role === ROLES.OWNER
  const canEditVapiKeys = !isTeamMember || teamMember?.teamRole === 'admin'

  // Account VAPI keys state
  const [acctLoading, setAcctLoading] = useState(true)
  const [acctSaving, setAcctSaving] = useState(false)
  const [acctError, setAcctError] = useState('')
  const [acctSuccess, setAcctSuccess] = useState('')
  const [acctVapiApiKey, setAcctVapiApiKey] = useState('')
  const [acctVapiPublicKey, setAcctVapiPublicKey] = useState('')
  const [acctHasVapi, setAcctHasVapi] = useState(false)
  const [acctHasVapiPublic, setAcctHasVapiPublic] = useState(false)
  const [acctMaskedVapi, setAcctMaskedVapi] = useState('')
  const [acctMaskedVapiPublic, setAcctMaskedVapiPublic] = useState('')

  // Trigger API key state
  const [triggerLoading, setTriggerLoading] = useState(true)
  const [triggerGenerating, setTriggerGenerating] = useState(false)
  const [hasTriggerKey, setHasTriggerKey] = useState(false)
  const [maskedTriggerKey, setMaskedTriggerKey] = useState('')
  const [newTriggerKey, setNewTriggerKey] = useState('')

  // Platform keys state (OWNER only)
  const [platLoading, setPlatLoading] = useState(true)
  const [platSaving, setPlatSaving] = useState(false)
  const [platError, setPlatError] = useState('')
  const [platSuccess, setPlatSuccess] = useState('')
  const [openaiApiKey, setOpenaiApiKey] = useState('')
  const [elevenLabsApiKey, setElevenLabsApiKey] = useState('')
  const [anthropicApiKey, setAnthropicApiKey] = useState('')
  const [hasOpenai, setHasOpenai] = useState(false)
  const [hasElevenLabs, setHasElevenLabs] = useState(false)
  const [hasAnthropic, setHasAnthropic] = useState(false)
  const [maskedOpenai, setMaskedOpenai] = useState('')
  const [maskedElevenLabs, setMaskedElevenLabs] = useState('')
  const [maskedAnthropic, setMaskedAnthropic] = useState('')
  const [n8nUrl, setN8nUrl] = useState('')
  const [n8nApiKey, setN8nApiKey] = useState('')
  const [n8nPgMemoryCredId, setN8nPgMemoryCredId] = useState('')
  const [savedN8nPgMemoryCredId, setSavedN8nPgMemoryCredId] = useState('')
  const [chatbotGlobalRules, setChatbotGlobalRules] = useState('')
  const [chatbotContextWindowLength, setChatbotContextWindowLength] = useState(10)
  const [chatbotDefaultsSaving, setChatbotDefaultsSaving] = useState(false)
  const [hasN8nUrl, setHasN8nUrl] = useState(false)
  const [hasN8nApiKey, setHasN8nApiKey] = useState(false)
  const [maskedN8nUrl, setMaskedN8nUrl] = useState('')
  const [maskedN8nApiKey, setMaskedN8nApiKey] = useState('')
  const [openaiBalanceInput, setOpenaiBalanceInput] = useState('0')
  const [savedOpenaiBalance, setSavedOpenaiBalance] = useState(0)
  const [openaiBalanceUpdatedAt, setOpenaiBalanceUpdatedAt] = useState(null)
  const [openaiUsedUsd, setOpenaiUsedUsd] = useState(0)
  const [openaiRemainingUsd, setOpenaiRemainingUsd] = useState(0)

  useEffect(() => {
    if (isOwner && canEditVapiKeys) {
      fetchAccountKeys()
    }
    if (canEditVapiKeys) {
      fetchTriggerKey()
    }
    if (isOwner) {
      fetchPlatformSettings()
      fetchOpenaiBalanceDetails()
    }
  }, [])

  const fetchAccountKeys = async () => {
    setAcctLoading(true)
    try {
      const { data } = await accountSettingsAPI.getVapiKeys()
      setAcctHasVapi(data.hasVapi)
      setAcctHasVapiPublic(data.hasVapiPublicKey)
      setAcctMaskedVapi(data.vapiApiKey || '')
      setAcctMaskedVapiPublic(data.vapiPublicKey || '')
    } catch (err) {
      setAcctError(err.response?.data?.error || 'Failed to load VAPI keys')
    } finally {
      setAcctLoading(false)
    }
  }

  const fetchTriggerKey = async () => {
    setTriggerLoading(true)
    try {
      const { data } = await accountSettingsAPI.getTriggerKey()
      setHasTriggerKey(data.hasTriggerKey)
      setMaskedTriggerKey(data.triggerApiKey || '')
    } catch (err) {
      // silently fail — not critical
    } finally {
      setTriggerLoading(false)
    }
  }

  const handleGenerateTriggerKey = async () => {
    if (hasTriggerKey && !confirm(t('settings.triggerKeyReplaceConfirm'))) return
    setTriggerGenerating(true)
    setNewTriggerKey('')
    setAcctError('')
    setAcctSuccess('')
    try {
      const { data } = await accountSettingsAPI.generateTriggerKey()
      setNewTriggerKey(data.triggerApiKey)
      setHasTriggerKey(true)
      setMaskedTriggerKey('')  // will show new key instead
      setAcctSuccess(t('settings.triggerKeyGenerated'))
      setTimeout(() => setAcctSuccess(''), 5000)
    } catch (err) {
      setAcctError(err.response?.data?.error || 'Failed to generate trigger key')
    } finally {
      setTriggerGenerating(false)
    }
  }

  const fetchPlatformSettings = async () => {
    setPlatLoading(true)
    try {
      const { data } = await platformSettingsAPI.get()
      setHasOpenai(data.hasOpenai)
      setHasElevenLabs(data.hasElevenLabs)
      setHasAnthropic(data.hasAnthropic)
      setMaskedOpenai(data.openaiApiKey || '')
      setMaskedElevenLabs(data.elevenLabsApiKey || '')
      setMaskedAnthropic(data.anthropicApiKey || '')
      setHasN8nUrl(data.hasN8nUrl)
      setHasN8nApiKey(data.hasN8nApiKey)
      setMaskedN8nUrl(data.n8nUrl || '')
      setMaskedN8nApiKey(data.n8nApiKey || '')
      setSavedN8nPgMemoryCredId(data.n8nPostgresMemoryCredentialId || '')
      setChatbotGlobalRules(data.chatbotGlobalRules || '')
      setChatbotContextWindowLength(data.chatbotContextWindowLength || 10)
      setOpenaiBalanceInput(String(data.openaiBalance ?? 0))
      setSavedOpenaiBalance(data.openaiBalance ?? 0)
      setOpenaiBalanceUpdatedAt(data.openaiBalanceUpdatedAt || null)
    } catch (err) {
      setPlatError(err.response?.data?.error || 'Failed to load platform settings')
    } finally {
      setPlatLoading(false)
    }
  }

  const fetchOpenaiBalanceDetails = async () => {
    try {
      const { data } = await platformSettingsAPI.getOpenaiBalance()
      setOpenaiUsedUsd(data.used || 0)
      setOpenaiRemainingUsd(data.remaining || 0)
    } catch {
      // 403 for non-owners
    }
  }

  const handleOpenaiBalanceSave = async () => {
    setPlatError('')
    setPlatSuccess('')
    setPlatSaving(true)
    try {
      const v = parseFloat(openaiBalanceInput)
      if (!Number.isFinite(v) || v < 0) {
        setPlatError('Enter a non-negative number')
        return
      }
      const { data } = await platformSettingsAPI.update({ openaiBalance: v })
      setSavedOpenaiBalance(data.openaiBalance ?? 0)
      setOpenaiBalanceUpdatedAt(data.openaiBalanceUpdatedAt || null)
      setOpenaiUsedUsd(0)
      setOpenaiRemainingUsd(data.openaiBalance ?? 0)
      setPlatSuccess('OpenAI balance updated. Usage history was reset.')
    } catch (err) {
      setPlatError(err.response?.data?.error || 'Failed to update OpenAI balance')
    } finally {
      setPlatSaving(false)
    }
  }

  const handleAcctSave = async (field) => {
    setAcctError('')
    setAcctSuccess('')
    setAcctSaving(true)
    try {
      const payload = {}
      if (field === 'vapi') payload.vapiApiKey = acctVapiApiKey
      if (field === 'vapiPublic') payload.vapiPublicKey = acctVapiPublicKey
      const { data } = await accountSettingsAPI.updateVapiKeys(payload)
      setAcctHasVapi(data.hasVapi)
      setAcctHasVapiPublic(data.hasVapiPublicKey)
      setAcctMaskedVapi(data.vapiApiKey || '')
      setAcctMaskedVapiPublic(data.vapiPublicKey || '')
      setAcctVapiApiKey('')
      setAcctVapiPublicKey('')
      const fieldLabel = field === 'vapi' ? 'VAPI API' : 'VAPI Public'
      setAcctSuccess(`${fieldLabel} key updated successfully`)
      setTimeout(() => setAcctSuccess(''), 3000)
    } catch (err) {
      setAcctError(err.response?.data?.error || 'Failed to update VAPI key')
    } finally {
      setAcctSaving(false)
    }
  }

  const handleAcctRemove = async (field) => {
    const fieldLabel = field === 'vapi' ? 'VAPI API' : 'VAPI Public'
    if (!confirm(`Are you sure you want to remove the ${fieldLabel} key?`)) return
    setAcctError('')
    setAcctSuccess('')
    setAcctSaving(true)
    try {
      const payload = {}
      if (field === 'vapi') payload.vapiApiKey = ''
      if (field === 'vapiPublic') payload.vapiPublicKey = ''
      const { data } = await accountSettingsAPI.updateVapiKeys(payload)
      setAcctHasVapi(data.hasVapi)
      setAcctHasVapiPublic(data.hasVapiPublicKey)
      setAcctMaskedVapi(data.vapiApiKey || '')
      setAcctMaskedVapiPublic(data.vapiPublicKey || '')
      setAcctSuccess(`${fieldLabel} key removed`)
      setTimeout(() => setAcctSuccess(''), 3000)
    } catch (err) {
      setAcctError(err.response?.data?.error || 'Failed to remove key')
    } finally {
      setAcctSaving(false)
    }
  }

  const handlePlatSave = async (field) => {
    setPlatError('')
    setPlatSuccess('')
    setPlatSaving(true)
    try {
      const payload = {}
      if (field === 'openai') payload.openaiApiKey = openaiApiKey
      if (field === 'elevenLabs') payload.elevenLabsApiKey = elevenLabsApiKey
      if (field === 'anthropic') payload.anthropicApiKey = anthropicApiKey
      if (field === 'n8nUrl') payload.n8nUrl = n8nUrl
      if (field === 'n8nApiKey') payload.n8nApiKey = n8nApiKey
      if (field === 'n8nPgMemoryCredId') payload.n8nPostgresMemoryCredentialId = n8nPgMemoryCredId
      const { data } = await platformSettingsAPI.update(payload)
      setHasOpenai(data.hasOpenai)
      setHasElevenLabs(data.hasElevenLabs)
      setHasAnthropic(data.hasAnthropic)
      setMaskedOpenai(data.openaiApiKey || '')
      setMaskedElevenLabs(data.elevenLabsApiKey || '')
      setMaskedAnthropic(data.anthropicApiKey || '')
      setHasN8nUrl(data.hasN8nUrl)
      setHasN8nApiKey(data.hasN8nApiKey)
      setMaskedN8nUrl(data.n8nUrl || '')
      setMaskedN8nApiKey(data.n8nApiKey || '')
      setSavedN8nPgMemoryCredId(data.n8nPostgresMemoryCredentialId || '')
      setOpenaiApiKey('')
      setElevenLabsApiKey('')
      setAnthropicApiKey('')
      setN8nUrl('')
      setN8nApiKey('')
      setN8nPgMemoryCredId('')
      const fieldLabel = { elevenLabs: 'ElevenLabs', openai: 'OpenAI', anthropic: 'Anthropic', n8nUrl: 'n8n URL', n8nApiKey: 'n8n API Key', n8nPgMemoryCredId: 'n8n Postgres Memory Credential ID' }[field] || field
      setPlatSuccess(`${fieldLabel} key updated successfully`)
      setTimeout(() => setPlatSuccess(''), 3000)
    } catch (err) {
      setPlatError(err.response?.data?.error || 'Failed to update settings')
    } finally {
      setPlatSaving(false)
    }
  }

  const handlePlatRemove = async (field) => {
    const fieldLabel = { elevenLabs: 'ElevenLabs', openai: 'OpenAI', anthropic: 'Anthropic', n8nUrl: 'n8n URL', n8nApiKey: 'n8n API Key', n8nPgMemoryCredId: 'n8n Postgres Memory Credential ID' }[field] || field
    if (!confirm(`Are you sure you want to remove the ${fieldLabel}?`)) return
    setPlatError('')
    setPlatSuccess('')
    setPlatSaving(true)
    try {
      const payload = {}
      if (field === 'openai') payload.openaiApiKey = ''
      if (field === 'elevenLabs') payload.elevenLabsApiKey = ''
      if (field === 'anthropic') payload.anthropicApiKey = ''
      if (field === 'n8nUrl') payload.n8nUrl = ''
      if (field === 'n8nApiKey') payload.n8nApiKey = ''
      if (field === 'n8nPgMemoryCredId') payload.n8nPostgresMemoryCredentialId = ''
      const { data } = await platformSettingsAPI.update(payload)
      setHasOpenai(data.hasOpenai)
      setHasElevenLabs(data.hasElevenLabs)
      setHasAnthropic(data.hasAnthropic)
      setMaskedOpenai(data.openaiApiKey || '')
      setMaskedElevenLabs(data.elevenLabsApiKey || '')
      setMaskedAnthropic(data.anthropicApiKey || '')
      setHasN8nUrl(data.hasN8nUrl)
      setHasN8nApiKey(data.hasN8nApiKey)
      setMaskedN8nUrl(data.n8nUrl || '')
      setMaskedN8nApiKey(data.n8nApiKey || '')
      setSavedN8nPgMemoryCredId(data.n8nPostgresMemoryCredentialId || '')
      setPlatSuccess(`${fieldLabel} key removed`)
      setTimeout(() => setPlatSuccess(''), 3000)
    } catch (err) {
      setPlatError(err.response?.data?.error || 'Failed to remove key')
    } finally {
      setPlatSaving(false)
    }
  }

  const handleChatbotDefaultsSave = async () => {
    setPlatError('')
    setPlatSuccess('')
    setChatbotDefaultsSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({
        chatbotGlobalRules,
        chatbotContextWindowLength: parseInt(chatbotContextWindowLength, 10) || 10
      })
      setChatbotGlobalRules(data.chatbotGlobalRules || '')
      setChatbotContextWindowLength(data.chatbotContextWindowLength || 10)
      setPlatSuccess('Chatbot defaults saved. Run the resync to apply to existing chatbots.')
      setTimeout(() => setPlatSuccess(''), 5000)
    } catch (err) {
      setPlatError(err.response?.data?.error || 'Failed to save chatbot defaults')
    } finally {
      setChatbotDefaultsSaving(false)
    }
  }

  // Accordion state
  const [openSections, setOpenSections] = useState({})
  const toggleSection = (id) => setOpenSections(prev => ({ ...prev, [id]: !prev[id] }))

  const showLoading = (canEditVapiKeys && acctLoading) || (isOwner && platLoading)

  if (showLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  // Regular team members without admin access
  if (!canEditVapiKeys) {
    return (
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6 text-center">
        <p className="text-gray-500 dark:text-gray-400">{t('settings.apiKeysAdminOnly')}</p>
      </div>
    )
  }

  // Reusable key row component
  const KeyRow = ({ title, description, hasKey, masked, inputValue, onInputChange, onSave, onRemove, saving, placeholder, statusLabel = 'Connected' }) => (
    <div className="border-t border-gray-100 dark:border-gray-700/30">
      <div className="px-5 py-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{title}</span>
            {hasKey && (
              <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-green-500/15 text-green-400">
                {statusLabel}
              </span>
            )}
          </div>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-500">{description}</p>
        {hasKey && masked && (
          <div className="flex items-center justify-between p-2.5 bg-gray-50 dark:bg-[#16181c] rounded-lg border border-gray-200 dark:border-gray-700/30">
            <span className="text-xs font-mono text-gray-500 dark:text-gray-500 truncate">{masked}</span>
            {onRemove && (
              <button onClick={onRemove} disabled={saving} className="text-xs text-red-400 hover:text-red-300 disabled:opacity-50 flex-shrink-0 ml-2">
                {t('common.remove')}
              </button>
            )}
          </div>
        )}
        {onInputChange && (
          <div className="flex gap-2">
            <input
              type="password"
              value={inputValue}
              onChange={onInputChange}
              placeholder={placeholder}
              className="flex-1 px-3 py-2 bg-gray-50 dark:bg-[#16181c] border border-gray-200 dark:border-gray-700/30 rounded-lg text-gray-900 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-gray-500 font-mono text-sm placeholder:text-gray-400 dark:placeholder:text-gray-600"
            />
            <button
              onClick={onSave}
              disabled={saving || !inputValue?.trim()}
              className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-500 disabled:opacity-30 text-sm font-medium transition-colors"
            >
              {saving ? t('common.saving') : hasKey ? t('common.update') : t('common.save')}
            </button>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="space-y-4">
      {(acctError || platError) && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {acctError || platError}
        </div>
      )}
      {(acctSuccess || platSuccess) && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {acctSuccess || platSuccess}
        </div>
      )}

      {/* ===== Account VAPI Keys Dropdown ===== */}
      {isOwner && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-700/50 overflow-hidden">
          <button
            onClick={() => toggleSection('acctVapi')}
            className="w-full flex items-center justify-between px-5 py-4 bg-white dark:bg-[#1e2024] hover:bg-gray-50 dark:hover:bg-[#252830] transition-colors"
          >
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200 text-left">{t('settings.accountVapiKeys')}</h3>
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-0.5 text-left">{t('settings.accountVapiKeysDesc')}</p>
            </div>
            <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 flex-shrink-0 ml-4 ${openSections.acctVapi ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {openSections.acctVapi && (
            <>
              <KeyRow
                title={t('settings.vapiApiKey')}
                description={t('settings.vapiApiKeyDesc')}
                hasKey={acctHasVapi}
                masked={acctMaskedVapi}
                inputValue={acctVapiApiKey}
                onInputChange={(e) => setAcctVapiApiKey(e.target.value)}
                onSave={() => handleAcctSave('vapi')}
                onRemove={() => handleAcctRemove('vapi')}
                saving={acctSaving}
                placeholder={acctHasVapi ? t('settings.enterNewKey') : t('settings.enterVapiKey')}
              />
              <KeyRow
                title={t('settings.vapiPublicKey')}
                description={t('settings.vapiPublicKeyDesc')}
                hasKey={acctHasVapiPublic}
                masked={acctMaskedVapiPublic}
                inputValue={acctVapiPublicKey}
                onInputChange={(e) => setAcctVapiPublicKey(e.target.value)}
                onSave={() => handleAcctSave('vapiPublic')}
                onRemove={() => handleAcctRemove('vapiPublic')}
                saving={acctSaving}
                placeholder={acctHasVapiPublic ? t('settings.enterNewKey') : t('settings.enterVapiPublicKey')}
              />
            </>
          )}
        </div>
      )}

      {/* ===== Trigger API Key Dropdown ===== */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-700/50 overflow-hidden">
        <button
          onClick={() => toggleSection('trigger')}
          className="w-full flex items-center justify-between px-5 py-4 bg-white dark:bg-[#1e2024] hover:bg-gray-50 dark:hover:bg-[#252830] transition-colors"
        >
          <div className="flex items-center gap-2">
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200 text-left">{t('settings.triggerApiKey')}</h3>
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-0.5 text-left">{t('settings.triggerApiKeyDesc')}</p>
            </div>
            {hasTriggerKey && !newTriggerKey && (
              <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-green-500/15 text-green-400">
                Active
              </span>
            )}
          </div>
          <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 flex-shrink-0 ml-4 ${openSections.trigger ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {openSections.trigger && (
          <div className="border-t border-gray-100 dark:border-gray-700/30 px-5 py-4 space-y-3 bg-white dark:bg-[#16181c]">
            {triggerLoading ? (
              <div className="flex justify-center py-4">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-gray-500"></div>
              </div>
            ) : (
              <>
                {hasTriggerKey && !newTriggerKey && maskedTriggerKey && (
                  <div className="p-2.5 bg-gray-50 dark:bg-[#1a1c20] rounded-lg border border-gray-200 dark:border-gray-700/30">
                    <span className="text-xs font-mono text-gray-500 dark:text-gray-500">{maskedTriggerKey}</span>
                  </div>
                )}

                {newTriggerKey && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                    <p className="text-xs font-medium text-amber-400 mb-2">{t('settings.triggerKeyCopyWarning')}</p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 text-xs font-mono text-gray-300 bg-[#1a1c20] px-3 py-2 rounded break-all select-all">
                        {newTriggerKey}
                      </code>
                      <button
                        onClick={() => { navigator.clipboard.writeText(newTriggerKey) }}
                        className="px-3 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-500 text-xs font-medium flex-shrink-0"
                      >
                        {t('common.copy')}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  onClick={handleGenerateTriggerKey}
                  disabled={triggerGenerating}
                  className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-500 disabled:opacity-50 text-sm font-medium transition-colors"
                >
                  {triggerGenerating ? t('common.generating') : hasTriggerKey ? t('settings.regenerateTriggerKey') : t('settings.generateTriggerKey')}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* ===== Platform API Keys Dropdown (OWNER only) ===== */}
      {isOwner && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-700/50 overflow-hidden">
          <button
            onClick={() => toggleSection('platform')}
            className="w-full flex items-center justify-between px-5 py-4 bg-white dark:bg-[#1e2024] hover:bg-gray-50 dark:hover:bg-[#252830] transition-colors"
          >
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200 text-left">{t('settings.platformApiKeys')}</h3>
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-0.5 text-left">{t('settings.platformApiKeysDesc')}</p>
            </div>
            <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 flex-shrink-0 ml-4 ${openSections.platform ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {openSections.platform && (
            <>
              <KeyRow
                title={t('settings.openaiApiKey')}
                description={t('settings.openaiApiKeyDesc')}
                hasKey={hasOpenai}
                masked={maskedOpenai}
                inputValue={openaiApiKey}
                onInputChange={(e) => setOpenaiApiKey(e.target.value)}
                onSave={() => handlePlatSave('openai')}
                onRemove={() => handlePlatRemove('openai')}
                saving={platSaving}
                placeholder={hasOpenai ? t('settings.enterNewKey') : t('settings.enterOpenaiKey')}
              />
              <div className="px-5 py-4 border-t border-gray-200 dark:border-gray-700/50 bg-white dark:bg-[#1e2024]">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex-1 min-w-[240px]">
                    <h4 className="text-sm font-semibold text-gray-800 dark:text-gray-200">OpenAI Balance</h4>
                    <p className="text-xs text-gray-500 dark:text-gray-500 mt-0.5">
                      Copy your remaining credit from platform.openai.com/usage and paste it here. Each chat/embedding call deducts its cost. Saving resets the usage history.
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-3 text-xs">
                      <div>
                        <div className="text-gray-500 dark:text-gray-500">Starting</div>
                        <div className="font-mono text-gray-800 dark:text-gray-200">${(savedOpenaiBalance || 0).toFixed(4)}</div>
                      </div>
                      <div>
                        <div className="text-gray-500 dark:text-gray-500">Used</div>
                        <div className="font-mono text-red-500">${(openaiUsedUsd || 0).toFixed(4)}</div>
                      </div>
                      <div>
                        <div className="text-gray-500 dark:text-gray-500">Remaining</div>
                        <div className={`font-mono ${(openaiRemainingUsd || 0) < 5 ? 'text-red-500' : 'text-green-500'}`}>${(openaiRemainingUsd || 0).toFixed(4)}</div>
                      </div>
                    </div>
                    {openaiBalanceUpdatedAt && (
                      <div className="text-[11px] text-gray-400 mt-1">
                        Set on {new Date(openaiBalanceUpdatedAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                  <div className="flex items-end gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={openaiBalanceInput}
                      onChange={(e) => setOpenaiBalanceInput(e.target.value)}
                      placeholder="0.00"
                      className="w-32 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-[#0f1115] text-sm text-gray-800 dark:text-gray-200"
                    />
                    <button
                      onClick={handleOpenaiBalanceSave}
                      disabled={platSaving}
                      className="px-3 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium disabled:opacity-50"
                    >
                      {platSaving ? 'Saving…' : 'Set / Top up'}
                    </button>
                  </div>
                </div>
              </div>
              <KeyRow
                title={t('settings.elevenLabsApiKey')}
                description={t('settings.elevenLabsApiKeyDesc')}
                hasKey={hasElevenLabs}
                masked={maskedElevenLabs}
                inputValue={elevenLabsApiKey}
                onInputChange={(e) => setElevenLabsApiKey(e.target.value)}
                onSave={() => handlePlatSave('elevenLabs')}
                onRemove={() => handlePlatRemove('elevenLabs')}
                saving={platSaving}
                placeholder={hasElevenLabs ? t('settings.enterNewKey') : t('settings.enterElevenLabsKey')}
              />
              <KeyRow
                title={t('settings.anthropicApiKey')}
                description={t('settings.anthropicApiKeyDesc')}
                hasKey={hasAnthropic}
                masked={maskedAnthropic}
                inputValue={anthropicApiKey}
                onInputChange={(e) => setAnthropicApiKey(e.target.value)}
                onSave={() => handlePlatSave('anthropic')}
                onRemove={() => handlePlatRemove('anthropic')}
                saving={platSaving}
                placeholder={hasAnthropic ? t('settings.enterNewKey') : t('settings.anthropicKeyPlaceholder')}
              />
            </>
          )}
        </div>
      )}

      {/* ===== n8n Integration Dropdown (OWNER only) ===== */}
      {isOwner && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-700/50 overflow-hidden">
          <button
            onClick={() => toggleSection('n8n')}
            className="w-full flex items-center justify-between px-5 py-4 bg-white dark:bg-[#1e2024] hover:bg-gray-50 dark:hover:bg-[#252830] transition-colors"
          >
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200 text-left">n8n Integration</h3>
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-0.5 text-left">Connect your self-hosted n8n instance for chatbot workflows</p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 ml-4">
              {hasN8nUrl && hasN8nApiKey && (
                <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-green-500/15 text-green-400">
                  Connected
                </span>
              )}
              <svg className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${openSections.n8n ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </button>
          {openSections.n8n && (
            <>
              <KeyRow
                title="n8n Instance URL"
                description="The URL of your self-hosted n8n instance (e.g. https://n8n.yourdomain.com)"
                hasKey={hasN8nUrl}
                masked={maskedN8nUrl}
                inputValue={n8nUrl}
                onInputChange={(e) => setN8nUrl(e.target.value)}
                onSave={() => handlePlatSave('n8nUrl')}
                onRemove={() => handlePlatRemove('n8nUrl')}
                saving={platSaving}
                placeholder={hasN8nUrl ? 'Enter new URL' : 'https://n8n.yourdomain.com'}
                statusLabel="Configured"
              />
              <KeyRow
                title="n8n API Key"
                description="API key from your n8n instance (Settings > API)"
                hasKey={hasN8nApiKey}
                masked={maskedN8nApiKey}
                inputValue={n8nApiKey}
                onInputChange={(e) => setN8nApiKey(e.target.value)}
                onSave={() => handlePlatSave('n8nApiKey')}
                onRemove={() => handlePlatRemove('n8nApiKey')}
                saving={platSaving}
                placeholder={hasN8nApiKey ? 'Enter new API key' : 'Enter n8n API key'}
              />
              <KeyRow
                title="n8n Postgres Memory Credential ID"
                description="ID of the Postgres credential in n8n that backs chatbot memory persistence. Without this, chatbot conversations reset when n8n restarts. Create the Postgres credential once in n8n's UI (pointing at this Railway DB) and paste its ID here — it then applies to all chatbots."
                hasKey={!!savedN8nPgMemoryCredId}
                masked={savedN8nPgMemoryCredId}
                inputValue={n8nPgMemoryCredId}
                onInputChange={(e) => setN8nPgMemoryCredId(e.target.value)}
                onSave={() => handlePlatSave('n8nPgMemoryCredId')}
                onRemove={() => handlePlatRemove('n8nPgMemoryCredId')}
                saving={platSaving}
                placeholder={savedN8nPgMemoryCredId ? 'Enter new credential ID' : 'e.g. xT7qH2Lk9pRfA3Bd'}
                statusLabel="Configured"
              />

              <div className="border-t border-gray-100 dark:border-gray-700/30 p-5 space-y-4">
                <div>
                  <h4 className="text-sm font-medium text-gray-900 dark:text-white">Chatbot Defaults</h4>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Platform-wide rules and memory settings applied to every chatbot. Save here, then run the workflow resync to push to existing chatbots.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Global System Rules</label>
                  <p className="text-xs text-gray-500 dark:text-gray-500 mb-2">
                    Prepended to every chatbot's system prompt. Use it for hard rules like "do not request information already collected", "do not reset conversations on greetings", etc.
                  </p>
                  <textarea
                    value={chatbotGlobalRules}
                    onChange={(e) => setChatbotGlobalRules(e.target.value)}
                    rows={8}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-dark-border bg-white dark:bg-dark-card text-gray-900 dark:text-white font-mono"
                    placeholder={`# REGLAS GLOBALES\n- NUNCA solicites información que ya tengas registrada en el contexto de la conversación.\n- NUNCA reinicies la conversación; mantén el hilo y continúa desde donde quedó.\n- ...`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Memory Context Window (messages)</label>
                  <p className="text-xs text-gray-500 dark:text-gray-500 mb-2">
                    How many recent message turns the chatbot keeps in active memory per conversation. Higher = more context = higher LLM cost per turn. Range 1–200.
                  </p>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={chatbotContextWindowLength}
                    onChange={(e) => setChatbotContextWindowLength(parseInt(e.target.value, 10) || 10)}
                    className="w-32 px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-dark-border bg-white dark:bg-dark-card text-gray-900 dark:text-white"
                  />
                </div>

                <div>
                  <button
                    type="button"
                    onClick={handleChatbotDefaultsSave}
                    disabled={chatbotDefaultsSaving}
                    className="px-4 py-2 text-sm rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50"
                  >
                    {chatbotDefaultsSaving ? 'Saving…' : 'Save chatbot defaults'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function VapiKeyPoolTab() {
  const [loading, setLoading] = useState(true)
  const [keys, setKeys] = useState([])
  const [total, setTotal] = useState(0)
  const [available, setAvailable] = useState(0)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ label: '', orgEmail: '', vapiApiKey: '', vapiPublicKey: '' })
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({ label: '', orgEmail: '' })
  const [savingEdit, setSavingEdit] = useState(false)
  const { t } = useLanguage()

  useEffect(() => {
    fetchKeys()
  }, [])

  const fetchKeys = async () => {
    setLoading(true)
    try {
      const { data } = await vapiKeyPoolAPI.list()
      setKeys(data.keys)
      setTotal(data.total)
      setAvailable(data.available)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load key pool')
    } finally {
      setLoading(false)
    }
  }

  const handleAdd = async (e) => {
    e.preventDefault()
    if (!form.vapiApiKey || !form.vapiPublicKey) return
    setAdding(true)
    setError('')
    try {
      await vapiKeyPoolAPI.add(form)
      setForm({ label: '', orgEmail: '', vapiApiKey: '', vapiPublicKey: '' })
      setShowForm(false)
      setSuccess(t('settings.vapiPoolAdded'))
      setTimeout(() => setSuccess(''), 3000)
      fetchKeys()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add key pair')
    } finally {
      setAdding(false)
    }
  }

  const startEdit = (key) => {
    setEditingId(key.id)
    setEditForm({ label: key.label || '', orgEmail: key.orgEmail || '' })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditForm({ label: '', orgEmail: '' })
  }

  const handleSaveEdit = async (id) => {
    setSavingEdit(true)
    setError('')
    try {
      await vapiKeyPoolAPI.update(id, editForm)
      cancelEdit()
      setSuccess(t('settings.vapiPoolUpdated') || 'Updated')
      setTimeout(() => setSuccess(''), 3000)
      fetchKeys()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleRemove = async (id) => {
    if (!confirm(t('settings.vapiPoolRemoveConfirm'))) return
    setError('')
    try {
      await vapiKeyPoolAPI.remove(id)
      setSuccess(t('settings.vapiPoolRemoved'))
      setTimeout(() => setSuccess(''), 3000)
      fetchKeys()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to remove key pair')
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white">{t('settings.vapiPoolTitle')}</h2>
            <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">{t('settings.vapiPoolSubtitle')}</p>
          </div>
          {total > 0 && (
            <span className="px-3 py-1.5 bg-primary-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400 text-sm font-medium rounded-full">
              {t('settings.vapiPoolAvailable', { available, total })}
            </span>
          )}
        </div>
      </div>

      {/* Keys Table */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-dark-border">
          <h3 className="text-sm font-medium text-gray-900 dark:text-white">
            {t('settings.vapiPoolTitle')} ({total})
          </h3>
          <button
            onClick={() => setShowForm(!showForm)}
            className="px-3 py-1.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-medium"
          >
            {showForm ? '−' : '+'} {t('settings.vapiPoolAddKey')}
          </button>
        </div>

        {/* Add Form */}
        {showForm && (
          <form onSubmit={handleAdd} className="p-4 border-b border-gray-200 dark:border-dark-border bg-gray-50 dark:bg-dark-hover">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{t('settings.vapiPoolLabel')}</label>
                <input
                  type="text"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder={t('settings.vapiPoolLabelPlaceholder')}
                  className="w-full px-3 py-2 bg-white dark:bg-dark-card border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{t('settings.vapiPoolOrgEmail') || 'Email VAPI org'}</label>
                <input
                  type="email"
                  value={form.orgEmail}
                  onChange={(e) => setForm({ ...form, orgEmail: e.target.value })}
                  placeholder={t('settings.vapiPoolOrgEmailPlaceholder') || 'org-owner@email.com'}
                  className="w-full px-3 py-2 bg-white dark:bg-dark-card border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{t('settings.vapiPoolPrivateKey')} *</label>
                <input
                  type="password"
                  value={form.vapiApiKey}
                  onChange={(e) => setForm({ ...form, vapiApiKey: e.target.value })}
                  placeholder={t('settings.vapiPoolPrivateKeyPlaceholder')}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-dark-card border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">{t('settings.vapiPoolPublicKey')} *</label>
                <input
                  type="password"
                  value={form.vapiPublicKey}
                  onChange={(e) => setForm({ ...form, vapiPublicKey: e.target.value })}
                  placeholder={t('settings.vapiPoolPublicKeyPlaceholder')}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-dark-card border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end mt-3">
              <button
                type="submit"
                disabled={adding || !form.vapiApiKey || !form.vapiPublicKey}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
              >
                {adding ? '...' : t('settings.vapiPoolAddKey')}
              </button>
            </div>
          </form>
        )}

        {/* Keys List */}
        {keys.length === 0 ? (
          <div className="p-8 text-center">
            <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
            </svg>
            <h3 className="mt-2 text-sm font-medium text-gray-900 dark:text-white">{t('settings.vapiPoolEmpty')}</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('settings.vapiPoolEmptyDesc')}</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-dark-border">
            {keys.map((key) => (
              <div key={key.id} className="p-4 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-dark-hover transition-colors">
                <div className="flex-1 min-w-0">
                  {editingId === key.id ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={editForm.label}
                        onChange={(e) => setEditForm({ ...editForm, label: e.target.value })}
                        placeholder={t('settings.vapiPoolLabelPlaceholder')}
                        className="w-full px-3 py-2 bg-white dark:bg-dark-card border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                      />
                      <input
                        type="email"
                        value={editForm.orgEmail}
                        onChange={(e) => setEditForm({ ...editForm, orgEmail: e.target.value })}
                        placeholder={t('settings.vapiPoolOrgEmailPlaceholder') || 'org-owner@email.com'}
                        className="w-full px-3 py-2 bg-white dark:bg-dark-card border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-gray-900 dark:text-white">
                          {key.label || `Key #${key.id}`}
                        </span>
                        {key.orgEmail && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-400">
                            {t('settings.vapiPoolOrgEmail') || 'Email'}: {key.orgEmail}
                          </span>
                        )}
                        {key.assignedUser ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400">
                            {t('settings.vapiPoolAssigned')}: {key.assignedUser.email}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-400">
                            {t('settings.vapiPoolAvailableStatus')}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex gap-4 text-xs text-gray-500 dark:text-gray-400 font-mono">
                        <span>API: {key.maskedApiKey}</span>
                        <span>Public: {key.maskedPublicKey}</span>
                      </div>
                    </>
                  )}
                </div>
                <div className="ml-4 flex items-center gap-2">
                  {editingId === key.id ? (
                    <>
                      <button
                        onClick={() => handleSaveEdit(key.id)}
                        disabled={savingEdit}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50"
                      >
                        {savingEdit ? '…' : (t('common.save') || 'Save')}
                      </button>
                      <button
                        onClick={cancelEdit}
                        disabled={savingEdit}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-200 dark:bg-dark-hover text-gray-700 dark:text-gray-300 hover:bg-gray-300 disabled:opacity-50"
                      >
                        {t('common.cancel') || 'Cancel'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => startEdit(key)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-100 dark:bg-dark-hover text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-dark-card"
                      >
                        {t('common.edit') || 'Edit'}
                      </button>
                      <button
                        onClick={() => handleRemove(key.id)}
                        disabled={!!key.assignedUserId}
                        title={key.assignedUserId ? t('settings.vapiPoolCannotRemoveAssigned') : t('settings.vapiPoolRemove')}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed bg-red-500/10 text-red-500 hover:bg-red-500/20"
                      >
                        {t('settings.vapiPoolRemove')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function WebhooksTab() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [hasAccountWebhook, setHasAccountWebhook] = useState(false)
  const [maskedUrl, setMaskedUrl] = useState('')
  const [recurringWebhookUrl, setRecurringWebhookUrl] = useState('')
  const [reportWebhookUrl, setReportWebhookUrl] = useState('')
  const [hasReportWebhook, setHasReportWebhook] = useState(false)
  const [reportMaskedUrl, setReportMaskedUrl] = useState('')
  const [invoiceWebhookUrl, setInvoiceWebhookUrl] = useState('')
  const [hasInvoiceWebhook, setHasInvoiceWebhook] = useState(false)
  const [invoiceMaskedUrl, setInvoiceMaskedUrl] = useState('')
  const [hasRecurringWebhook, setHasRecurringWebhook] = useState(false)
  const [recurringMaskedUrl, setRecurringMaskedUrl] = useState('')
  const [failureWebhookUrl, setFailureWebhookUrl] = useState('')
  const [hasFailureWebhook, setHasFailureWebhook] = useState(false)
  const [failureMaskedUrl, setFailureMaskedUrl] = useState('')
  const { t } = useLanguage()

  useEffect(() => {
    fetchSettings()
  }, [])

  const fetchSettings = async () => {
    setLoading(true)
    try {
      const { data } = await platformSettingsAPI.get()
      setHasAccountWebhook(data.hasAccountWebhook)
      setMaskedUrl(data.accountWebhookUrl || '')
      setHasRecurringWebhook(data.hasRecurringPaymentWebhook)
      setRecurringMaskedUrl(data.recurringPaymentWebhookUrl || '')
      setHasReportWebhook(data.hasPaymentReportWebhook)
      setReportMaskedUrl(data.paymentReportWebhookUrl || '')
      setHasInvoiceWebhook(data.hasInvoiceWebhook)
      setInvoiceMaskedUrl(data.invoiceWebhookUrl || '')
      setHasFailureWebhook(data.hasFailureWebhook)
      setFailureMaskedUrl(data.failureWebhookUrl || '')
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

  const handleSave = async () => {
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({ accountWebhookUrl: webhookUrl })
      setHasAccountWebhook(data.hasAccountWebhook)
      setMaskedUrl(data.accountWebhookUrl || '')
      setWebhookUrl('')
      setSuccess('Webhook URL saved successfully')
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save webhook')
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async () => {
    if (!confirm('Remove the account creation webhook URL?')) return
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({ accountWebhookUrl: '' })
      setHasAccountWebhook(data.hasAccountWebhook)
      setMaskedUrl(data.accountWebhookUrl || '')
      setSuccess('Webhook URL removed')
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to remove webhook')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveRecurring = async () => {
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({ recurringPaymentWebhookUrl: recurringWebhookUrl })
      setHasRecurringWebhook(data.hasRecurringPaymentWebhook)
      setRecurringMaskedUrl(data.recurringPaymentWebhookUrl || '')
      setHasReportWebhook(data.hasPaymentReportWebhook)
      setReportMaskedUrl(data.paymentReportWebhookUrl || '')
      setRecurringWebhookUrl('')
      setSuccess('Recurring payment webhook saved')
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save webhook')
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveRecurring = async () => {
    if (!confirm('Remove the recurring payment webhook URL?')) return
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({ recurringPaymentWebhookUrl: '' })
      setHasRecurringWebhook(data.hasRecurringPaymentWebhook)
      setRecurringMaskedUrl(data.recurringPaymentWebhookUrl || '')
      setHasReportWebhook(data.hasPaymentReportWebhook)
      setReportMaskedUrl(data.paymentReportWebhookUrl || '')
      setSuccess('Webhook URL removed')
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to remove webhook')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveFailure = async () => {
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({ failureWebhookUrl })
      setHasFailureWebhook(data.hasFailureWebhook)
      setFailureMaskedUrl(data.failureWebhookUrl || '')
      setFailureWebhookUrl('')
      setSuccess('Failure webhook saved')
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save webhook')
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveFailure = async () => {
    if (!confirm('Remove the failure webhook URL?')) return
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({ failureWebhookUrl: '' })
      setHasFailureWebhook(data.hasFailureWebhook)
      setFailureMaskedUrl(data.failureWebhookUrl || '')
      setSuccess('Webhook URL removed')
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to remove webhook')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center gap-3 mb-2">
          <svg className="w-6 h-6 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">{t('settings.webhooksTitle')}</h2>
        </div>
        <p className="text-gray-500 dark:text-gray-400 text-sm">{t('settings.webhooksSubtitle')}</p>
      </div>

      {/* Account Creation Webhook */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-medium text-gray-900 dark:text-white">{t('settings.accountWebhookUrl')}</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('settings.accountWebhookHint')}</p>
          </div>
          {hasAccountWebhook && (
            <span className="px-2 py-1 bg-green-500/10 text-green-500 text-xs font-medium rounded-full">Active</span>
          )}
        </div>

        {hasAccountWebhook && (
          <div className="mb-4 flex items-center justify-between bg-gray-50 dark:bg-dark-hover p-3 rounded-lg">
            <code className="text-sm text-gray-600 dark:text-gray-300 font-mono">{maskedUrl}</code>
            <button
              onClick={handleRemove}
              disabled={saving}
              className="ml-3 px-3 py-1.5 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 text-xs font-medium disabled:opacity-50"
            >
              Remove
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <input
            type="password"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder={hasAccountWebhook ? 'Enter new URL to replace...' : 'https://your-webhook-url.com/endpoint'}
            className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono text-sm"
          />
          <button
            onClick={handleSave}
            disabled={saving || !webhookUrl.trim()}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
          >
            {saving ? 'Saving...' : hasAccountWebhook ? 'Update' : 'Save'}
          </button>
        </div>
      </div>

      {/* Recurring Payment Webhook */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-medium text-gray-900 dark:text-white">Recurring Payment Webhook URL</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Fires before each recurring payment is charged to the client's saved card, and when a charge fails. Payload includes client info, phone number and amount.</p>
          </div>
          {hasRecurringWebhook && (
            <span className="px-2 py-1 bg-green-500/10 text-green-500 text-xs font-medium rounded-full">Active</span>
          )}
        </div>

        {hasRecurringWebhook && (
          <div className="mb-4 flex items-center justify-between bg-gray-50 dark:bg-dark-hover p-3 rounded-lg">
            <code className="text-sm text-gray-600 dark:text-gray-300 font-mono">{recurringMaskedUrl}</code>
            <button
              onClick={handleRemoveRecurring}
              disabled={saving}
              className="ml-3 px-3 py-1.5 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 text-xs font-medium disabled:opacity-50"
            >
              Remove
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <input
            type="password"
            value={recurringWebhookUrl}
            onChange={(e) => setRecurringWebhookUrl(e.target.value)}
            placeholder={hasRecurringWebhook ? 'Enter new URL to replace...' : 'https://your-webhook-url.com/recurring-payments'}
            className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono text-sm"
          />
          <button
            onClick={handleSaveRecurring}
            disabled={saving || !recurringWebhookUrl.trim()}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
          >
            {saving ? 'Saving...' : hasRecurringWebhook ? 'Update' : 'Save'}
          </button>
        </div>
      </div>

      {/* Payment report webhook — where the post-payment usage report is sent */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-medium text-gray-900 dark:text-white">Payment Report Webhook URL</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Recibe el reporte de consumo después de cada pago (cliente, monto, período y el detalle día por día con hora exacta), más un <code>html</code> listo para enviar. Úsalo para mandarlo desde n8n con la cuenta de Google que ya tienes conectada ahí. Si lo dejas vacío, el correo sale por Gmail desde una cuenta de Google conectada en la plataforma.
            </p>
          </div>
          {hasReportWebhook && (
            <span className="px-2 py-1 bg-green-500/10 text-green-500 text-xs font-medium rounded-full">Active</span>
          )}
        </div>

        {hasReportWebhook && (
          <div className="mb-4 flex items-center justify-between bg-gray-50 dark:bg-dark-hover p-3 rounded-lg">
            <code className="text-sm text-gray-600 dark:text-gray-300 font-mono">{reportMaskedUrl}</code>
            <button
              onClick={async () => {
                setSaving(true)
                try {
                  const { data } = await platformSettingsAPI.update({ paymentReportWebhookUrl: '' })
                  setHasReportWebhook(data.hasPaymentReportWebhook)
                  setReportMaskedUrl('')
                  setReportWebhookUrl('')
                  setSuccess('Webhook de reportes eliminado')
                } catch (err) {
                  setError(err.response?.data?.error || 'No se pudo eliminar')
                } finally { setSaving(false) }
              }}
              disabled={saving}
              className="ml-3 px-3 py-1.5 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 text-xs font-medium disabled:opacity-50"
            >
              Remove
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <input
            type="password"
            value={reportWebhookUrl}
            onChange={(e) => setReportWebhookUrl(e.target.value)}
            placeholder={hasReportWebhook ? 'Enter new URL to replace...' : 'https://tu-n8n.com/webhook/reporte-de-pago'}
            className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono text-sm"
          />
          <button
            onClick={async () => {
              setSaving(true)
              try {
                const { data } = await platformSettingsAPI.update({ paymentReportWebhookUrl: reportWebhookUrl })
                setHasReportWebhook(data.hasPaymentReportWebhook)
                setReportMaskedUrl(data.paymentReportWebhookUrl || '')
                setReportWebhookUrl('')
                setSuccess('Webhook de reportes guardado')
              } catch (err) {
                setError(err.response?.data?.error || 'No se pudo guardar')
              } finally { setSaving(false) }
            }}
            disabled={saving || !reportWebhookUrl.trim()}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
          >
            {saving ? 'Saving...' : hasReportWebhook ? 'Update' : 'Save'}
          </button>
        </div>
      </div>

      {/* Invoice webhook — where every newly issued invoice is handed over.
          Immediately after the payment-report webhook above, because the two
          fire on the same event (a payment settling) and are configured the
          same way; somebody setting one up will want the other. */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-medium text-gray-900 dark:text-white">Invoice Webhook URL</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Recibe cada factura en el momento en que se emite, con un <code>html</code> listo para enviar y todos
              los datos del documento (número, fechas, importes, emisor, cliente y conceptos). Trae también{' '}
              <code>to</code> (el cliente) y <code>cc</code> (la copia del emisor, configurada en{' '}
              <strong>Copia de facturas</strong> dentro del perfil de facturación). Si lo dejas vacío{' '}
              <strong>no se envía ninguna factura automáticamente</strong>: a diferencia del reporte de consumo,
              aquí no hay envío por Gmail de respaldo.
            </p>
          </div>
          {hasInvoiceWebhook && (
            <span className="px-2 py-1 bg-green-500/10 text-green-500 text-xs font-medium rounded-full">Active</span>
          )}
        </div>

        {hasInvoiceWebhook && (
          <div className="mb-4 flex items-center justify-between bg-gray-50 dark:bg-dark-hover p-3 rounded-lg">
            <code className="text-sm text-gray-600 dark:text-gray-300 font-mono">{invoiceMaskedUrl}</code>
            <button
              onClick={async () => {
                setSaving(true)
                try {
                  const { data } = await platformSettingsAPI.update({ invoiceWebhookUrl: '' })
                  setHasInvoiceWebhook(data.hasInvoiceWebhook)
                  setInvoiceMaskedUrl('')
                  setInvoiceWebhookUrl('')
                  setSuccess('Webhook de facturas eliminado')
                } catch (err) {
                  setError(err.response?.data?.error || 'No se pudo eliminar')
                } finally { setSaving(false) }
              }}
              disabled={saving}
              className="ml-3 px-3 py-1.5 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 text-xs font-medium disabled:opacity-50"
            >
              Remove
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <input
            type="password"
            value={invoiceWebhookUrl}
            onChange={(e) => setInvoiceWebhookUrl(e.target.value)}
            placeholder={hasInvoiceWebhook ? 'Enter new URL to replace...' : 'https://tu-n8n.com/webhook/factura'}
            className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono text-sm"
          />
          <button
            onClick={async () => {
              setSaving(true)
              try {
                const { data } = await platformSettingsAPI.update({ invoiceWebhookUrl })
                setHasInvoiceWebhook(data.hasInvoiceWebhook)
                setInvoiceMaskedUrl(data.invoiceWebhookUrl || '')
                setInvoiceWebhookUrl('')
                setSuccess('Webhook de facturas guardado')
              } catch (err) {
                setError(err.response?.data?.error || 'No se pudo guardar')
              } finally { setSaving(false) }
            }}
            disabled={saving || !invoiceWebhookUrl.trim()}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
          >
            {saving ? 'Saving...' : hasInvoiceWebhook ? 'Update' : 'Save'}
          </button>
        </div>
      </div>

      {/* Failure Webhook */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-medium text-gray-900 dark:text-white">Failure Webhook URL</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Receives every agent and server failure across all clients: failed voice calls, chatbot (n8n) errors, tool failures, and unhandled server errors. Payload includes client, agent, reason, and context.</p>
          </div>
          {hasFailureWebhook && (
            <span className="px-2 py-1 bg-green-500/10 text-green-500 text-xs font-medium rounded-full">Active</span>
          )}
        </div>

        {hasFailureWebhook && (
          <div className="mb-4 flex items-center justify-between bg-gray-50 dark:bg-dark-hover p-3 rounded-lg">
            <code className="text-sm text-gray-600 dark:text-gray-300 font-mono">{failureMaskedUrl}</code>
            <button
              onClick={handleRemoveFailure}
              disabled={saving}
              className="ml-3 px-3 py-1.5 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 text-xs font-medium disabled:opacity-50"
            >
              Remove
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <input
            type="password"
            value={failureWebhookUrl}
            onChange={(e) => setFailureWebhookUrl(e.target.value)}
            placeholder={hasFailureWebhook ? 'Enter new URL to replace...' : 'https://your-webhook-url.com/failures'}
            className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono text-sm"
          />
          <button
            onClick={handleSaveFailure}
            disabled={saving || !failureWebhookUrl.trim()}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
          >
            {saving ? 'Saving...' : hasFailureWebhook ? 'Update' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

function SlackTab() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [hasSlackWebhook, setHasSlackWebhook] = useState(false)
  const [maskedUrl, setMaskedUrl] = useState('')
  const { t } = useLanguage()

  useEffect(() => {
    fetchSettings()
  }, [])

  const fetchSettings = async () => {
    setLoading(true)
    try {
      const { data } = await platformSettingsAPI.get()
      setHasSlackWebhook(data.hasSlackWebhook)
      setMaskedUrl(data.slackWebhookUrl || '')
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

  const handleSave = async () => {
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({ slackWebhookUrl: webhookUrl })
      setHasSlackWebhook(data.hasSlackWebhook)
      setMaskedUrl(data.slackWebhookUrl || '')
      setWebhookUrl('')
      setSuccess(t('settings.slackSaved'))
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save webhook')
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async () => {
    if (!confirm(t('settings.slackRemoveConfirm'))) return
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const { data } = await platformSettingsAPI.update({ slackWebhookUrl: '' })
      setHasSlackWebhook(data.hasSlackWebhook)
      setMaskedUrl(data.slackWebhookUrl || '')
      setSuccess(t('settings.slackRemoved'))
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to remove webhook')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center gap-3 mb-2">
          <svg className="w-6 h-6 text-primary-500" fill="currentColor" viewBox="0 0 24 24">
            <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.27 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.163 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.163 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.163 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.27a2.527 2.527 0 0 1-2.52-2.523 2.527 2.527 0 0 1 2.52-2.52h6.315A2.528 2.528 0 0 1 24 15.163a2.528 2.528 0 0 1-2.522 2.523h-6.315z"/>
          </svg>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">{t('settings.slackTitle')}</h2>
        </div>
        <p className="text-gray-500 dark:text-gray-400 text-sm">{t('settings.slackSubtitle')}</p>
      </div>

      {/* Webhook URL */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-medium text-gray-900 dark:text-white">{t('settings.slackWebhookUrl')}</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('settings.slackWebhookHint')}</p>
          </div>
          {hasSlackWebhook && (
            <span className="px-2 py-1 bg-green-500/10 text-green-500 text-xs font-medium rounded-full">Active</span>
          )}
        </div>

        {hasSlackWebhook && (
          <div className="mb-4 flex items-center justify-between bg-gray-50 dark:bg-dark-hover p-3 rounded-lg">
            <code className="text-sm text-gray-600 dark:text-gray-300 font-mono">{maskedUrl}</code>
            <button
              onClick={handleRemove}
              disabled={saving}
              className="ml-3 px-3 py-1.5 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 text-xs font-medium disabled:opacity-50"
            >
              {t('settings.slackRemove')}
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <input
            type="password"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder={hasSlackWebhook ? 'Enter new URL to replace...' : t('settings.slackWebhookPlaceholder')}
            className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono text-sm"
          />
          <button
            onClick={handleSave}
            disabled={saving || !webhookUrl.trim()}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
          >
            {saving ? 'Saving...' : hasSlackWebhook ? 'Update' : t('settings.slackSave')}
          </button>
        </div>
      </div>
    </div>
  )
}

function ComplianceTab() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [activeSection, setActiveSection] = useState('overview')
  const [settings, setSettings] = useState({
    hipaaEnabled: false,
    baaSignedDate: '',
    baaCounterparty: '',
    baaDocumentUrl: '',
    complianceOfficer: '',
    dataRetentionDays: 365,
    lastReviewDate: '',
    nextReviewDate: '',
    notes: ''
  })
  const [auditLogs, setAuditLogs] = useState([])
  const [auditPagination, setAuditPagination] = useState({ page: 1, totalPages: 1, total: 0 })
  const [auditFilter, setAuditFilter] = useState('')
  const [baaExpanded, setBaaExpanded] = useState(false)
  const [baaCopied, setBaaCopied] = useState(false)
  const { t } = useLanguage()

  useEffect(() => {
    fetchSettings()
  }, [])

  useEffect(() => {
    if (activeSection === 'audit') {
      fetchAuditLogs()
    }
  }, [activeSection, auditPagination.page, auditFilter])

  const fetchSettings = async () => {
    setLoading(true)
    try {
      const { data } = await complianceAPI.getSettings()
      setSettings({
        hipaaEnabled: data.hipaaEnabled || false,
        baaSignedDate: data.baaSignedDate ? data.baaSignedDate.split('T')[0] : '',
        baaCounterparty: data.baaCounterparty || '',
        baaDocumentUrl: data.baaDocumentUrl || '',
        complianceOfficer: data.complianceOfficer || '',
        dataRetentionDays: data.dataRetentionDays || 365,
        lastReviewDate: data.lastReviewDate ? data.lastReviewDate.split('T')[0] : '',
        nextReviewDate: data.nextReviewDate ? data.nextReviewDate.split('T')[0] : '',
        notes: data.notes || ''
      })
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load compliance settings')
    } finally {
      setLoading(false)
    }
  }

  const fetchAuditLogs = async () => {
    try {
      const params = { page: auditPagination.page, limit: 20 }
      if (auditFilter) params.action = auditFilter
      const { data } = await complianceAPI.getAuditLogs(params)
      setAuditLogs(data.logs || [])
      setAuditPagination(data.pagination || { page: 1, totalPages: 1, total: 0 })
    } catch (err) {
      console.error('Failed to load audit logs:', err)
    }
  }

  const handleSave = async () => {
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      await complianceAPI.updateSettings(settings)
      setSuccess(t('settings.complianceSaved'))
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save compliance settings')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  const sections = [
    { id: 'overview', label: t('settings.complianceOverview') },
    { id: 'settings', label: t('settings.complianceSettings') },
    { id: 'audit', label: t('settings.complianceAuditLog') }
  ]

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-500/10 border border-green-500/30 text-green-400 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      {/* Header */}
      <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
        <div className="flex items-center gap-3 mb-2">
          <svg className="w-6 h-6 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">{t('settings.complianceTitle')}</h2>
        </div>
        <p className="text-gray-500 dark:text-gray-400 text-sm">{t('settings.complianceSubtitle')}</p>
      </div>

      {/* Section Tabs */}
      <div className="flex gap-1 bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-1">
        {sections.map((section) => (
          <button
            key={section.id}
            onClick={() => setActiveSection(section.id)}
            className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeSection === section.id
                ? 'bg-primary-600 text-white'
                : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-dark-hover'
            }`}
          >
            {section.label}
          </button>
        ))}
      </div>

      {/* Overview Section */}
      {activeSection === 'overview' && (
        <div className="space-y-6">
          {/* Status Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-4">
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{t('settings.hipaaStatus')}</div>
              <div className={`text-sm font-semibold ${settings.hipaaEnabled ? 'text-green-500' : 'text-gray-400'}`}>
                {settings.hipaaEnabled ? t('settings.hipaaEnabled') : t('settings.hipaaDisabled')}
              </div>
            </div>
            <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-4">
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{t('settings.baaStatus')}</div>
              <div className={`text-sm font-semibold ${settings.baaSignedDate ? 'text-green-500' : 'text-yellow-500'}`}>
                {settings.baaSignedDate ? t('settings.baaSigned') : t('settings.baaNotSigned')}
              </div>
            </div>
            <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-4">
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{t('settings.complianceOfficer')}</div>
              <div className="text-sm font-semibold text-gray-900 dark:text-white">
                {settings.complianceOfficer || t('settings.notSet')}
              </div>
            </div>
            <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-4">
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{t('settings.dataRetention')}</div>
              <div className="text-sm font-semibold text-gray-900 dark:text-white">
                {settings.dataRetentionDays} {t('settings.days')}
              </div>
            </div>
          </div>

          {/* HIPAA Policy Summary */}
          <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">{t('settings.hipaaPolicySummary')}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border-l-4 border-blue-500 bg-blue-50/50 dark:bg-blue-500/5 rounded-r-lg p-4">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{t('settings.hipaaPrivacyRule')}</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400">{t('settings.hipaaPrivacyRuleDesc')}</p>
              </div>
              <div className="border-l-4 border-green-500 bg-green-50/50 dark:bg-green-500/5 rounded-r-lg p-4">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{t('settings.hipaaSecurityRule')}</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400">{t('settings.hipaaSecurityRuleDesc')}</p>
              </div>
              <div className="border-l-4 border-yellow-500 bg-yellow-50/50 dark:bg-yellow-500/5 rounded-r-lg p-4">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{t('settings.hipaaBreachNotification')}</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400">{t('settings.hipaaBreachNotificationDesc')}</p>
              </div>
              <div className="border-l-4 border-red-500 bg-red-50/50 dark:bg-red-500/5 rounded-r-lg p-4">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-1">{t('settings.hipaaEnforcement')}</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400">{t('settings.hipaaEnforcementDesc')}</p>
              </div>
            </div>
          </div>

          {/* BAA Document Template */}
          <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border">
            <button
              onClick={() => setBaaExpanded(!baaExpanded)}
              className="w-full flex items-center justify-between p-6 text-left"
            >
              <div className="flex items-center gap-3">
                <svg className="w-5 h-5 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t('settings.baaTemplateTitle')}</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{t('settings.baaTemplateDesc')}</p>
                </div>
              </div>
              <svg className={`w-5 h-5 text-gray-400 transition-transform ${baaExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {baaExpanded && (
              <div className="px-6 pb-6 space-y-4">
                <div className="bg-gray-50 dark:bg-dark-hover border border-gray-200 dark:border-dark-border rounded-lg p-4 max-h-96 overflow-y-auto">
                  <pre className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap font-mono leading-relaxed">
                    {t('settings.baaTemplate')}
                  </pre>
                </div>
                <div className="flex justify-end">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(t('settings.baaTemplate'))
                      setBaaCopied(true)
                      setTimeout(() => setBaaCopied(false), 2000)
                    }}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      baaCopied
                        ? 'bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/30'
                        : 'bg-primary-600 text-white hover:bg-primary-700'
                    }`}
                  >
                    {baaCopied ? (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        {t('settings.copiedToClipboard')}
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                        </svg>
                        {t('settings.copyToClipboard')}
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Settings Section */}
      {activeSection === 'settings' && (
        <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6 space-y-6">
          {/* HIPAA Toggle */}
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-medium text-gray-900 dark:text-white">{t('settings.enableHipaa')}</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{t('settings.hipaaStatus')}</p>
            </div>
            <button
              onClick={() => setSettings({ ...settings, hipaaEnabled: !settings.hipaaEnabled })}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                settings.hipaaEnabled ? 'bg-primary-600' : 'bg-gray-300 dark:bg-dark-border'
              }`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                settings.hipaaEnabled ? 'translate-x-6' : 'translate-x-1'
              }`} />
            </button>
          </div>

          <hr className="border-gray-200 dark:border-dark-border" />

          {/* BAA Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.baaSignedDate')}</label>
              <input
                type="date"
                value={settings.baaSignedDate}
                onChange={(e) => setSettings({ ...settings, baaSignedDate: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.baaCounterparty')}</label>
              <input
                type="text"
                value={settings.baaCounterparty}
                onChange={(e) => setSettings({ ...settings, baaCounterparty: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.baaDocumentUrl')}</label>
              <input
                type="url"
                value={settings.baaDocumentUrl}
                onChange={(e) => setSettings({ ...settings, baaDocumentUrl: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.complianceOfficer')}</label>
              <input
                type="text"
                value={settings.complianceOfficer}
                onChange={(e) => setSettings({ ...settings, complianceOfficer: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
              />
            </div>
          </div>

          {/* Retention & Review Dates */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.dataRetentionDays')}</label>
              <input
                type="number"
                min="1"
                value={settings.dataRetentionDays}
                onChange={(e) => setSettings({ ...settings, dataRetentionDays: parseInt(e.target.value, 10) || 365 })}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.lastReview')}</label>
              <input
                type="date"
                value={settings.lastReviewDate}
                onChange={(e) => setSettings({ ...settings, lastReviewDate: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.nextReview')}</label>
              <input
                type="date"
                value={settings.nextReviewDate}
                onChange={(e) => setSettings({ ...settings, nextReviewDate: e.target.value })}
                className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('settings.complianceNotes')}</label>
            <textarea
              rows={3}
              value={settings.notes}
              onChange={(e) => setSettings({ ...settings, notes: e.target.value })}
              placeholder={t('settings.complianceNotesPlaceholder')}
              className="w-full px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm resize-none"
            />
          </div>

          {/* Save Button */}
          <div className="flex justify-end">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
            >
              {saving ? t('common.saving') : t('common.saveChanges')}
            </button>
          </div>
        </div>
      )}

      {/* Audit Log Section */}
      {activeSection === 'audit' && (
        <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border p-6">
          {/* Filter */}
          <div className="flex items-center gap-3 mb-4">
            <input
              type="text"
              value={auditFilter}
              onChange={(e) => {
                setAuditFilter(e.target.value)
                setAuditPagination((p) => ({ ...p, page: 1 }))
              }}
              placeholder={t('settings.auditLogFilterAction')}
              className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dark-hover border border-gray-300 dark:border-dark-border rounded-lg text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
            />
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-dark-border">
                  <th className="text-left py-3 px-2 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('settings.auditLogDate')}</th>
                  <th className="text-left py-3 px-2 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('settings.auditLogActor')}</th>
                  <th className="text-left py-3 px-2 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('settings.auditLogAction')}</th>
                  <th className="text-left py-3 px-2 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('settings.auditLogResource')}</th>
                  <th className="text-left py-3 px-2 text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('settings.auditLogIp')}</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-gray-400 dark:text-gray-500">
                      {t('settings.auditLogEmpty')}
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="border-b border-gray-100 dark:border-dark-border/50 hover:bg-gray-50 dark:hover:bg-dark-hover">
                      <td className="py-2.5 px-2 text-gray-600 dark:text-gray-300 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-2 text-gray-900 dark:text-white">
                        {log.actorEmail || '-'}
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="px-2 py-0.5 bg-primary-500/10 text-primary-600 dark:text-primary-400 rounded text-xs font-medium">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-gray-600 dark:text-gray-300">
                        {log.resourceType ? `${log.resourceType}${log.resourceId ? ` #${log.resourceId}` : ''}` : '-'}
                      </td>
                      <td className="py-2.5 px-2 text-gray-500 dark:text-gray-400 font-mono text-xs">
                        {log.ipAddress || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {auditPagination.totalPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200 dark:border-dark-border">
              <button
                onClick={() => setAuditPagination((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
                disabled={auditPagination.page <= 1}
                className="px-3 py-1.5 text-sm text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-dark-hover rounded-lg disabled:opacity-50 hover:bg-gray-200 dark:hover:bg-dark-border"
              >
                {t('settings.auditLogPrevious')}
              </button>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {t('settings.auditLogPage', { page: auditPagination.page, totalPages: auditPagination.totalPages })}
              </span>
              <button
                onClick={() => setAuditPagination((p) => ({ ...p, page: Math.min(p.totalPages, p.page + 1) }))}
                disabled={auditPagination.page >= auditPagination.totalPages}
                className="px-3 py-1.5 text-sm text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-dark-hover rounded-lg disabled:opacity-50 hover:bg-gray-200 dark:hover:bg-dark-border"
              >
                {t('settings.auditLogNext')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

