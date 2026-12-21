import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation, Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { useLanguage } from '../../context/LanguageContext'
import { twilioAPI, creditsAPI, agentsAPI, chatbotsAPI, platformSettingsAPI, authAPI, invoicesAPI } from '../../services/api'
import ChatAssistant from './ChatAssistant'
import NotificationToasts from './NotificationToasts'
import ChargeBreakdown, { useChargeQuote } from './ChargeBreakdown'
import PaymentMethodPicker from './PaymentMethodPicker'
import { cardLabel } from '../../utils/cardLabel'
import { DEFAULT_BRAND_NAME, DEFAULT_BRAND_SHORT_NAME, DEFAULT_BRAND_TAGLINE, DEFAULT_BRAND_LOGO } from '../../utils/hostBranding'
import BrandLogo from '../BrandLogo'

// THIS MODAL IS THE ONLY PLACE A CLIENT TOPS UP. The screen that looks like the
// top-up page, Credits.jsx, has been orphaned since February and was deleted
// with this change — so every amount taken or committed to below has to quote
// its tax here, or it is quoted nowhere. A client asking for $100 under a
// partner that collects 27% pays $127, and must read that before committing.
//
// Renders nothing at all when no tax reaches the card: the quote endpoint
// answers `taxAmount: 0` and every block below is guarded on `taxAmount > 0`.
// That covers two cases now — an account under no tax-collecting partner, and
// one under a partner that SHOWS the tax on its invoices without charging it
// (BillingProfile.chargeTaxToClient, see server/src/utils/taxes.js). In both,
// the client is charged exactly what it typed, so there is nothing to warn
// about and these screens look as they did before any of this existed.
const quoteCharge = (amount) => creditsAPI.quote(amount).then(({ data }) => data)

const ROLES = {
  OWNER: 'OWNER',
  WHITELABEL: 'WHITELABEL',
  AGENCY: 'AGENCY',
  CLIENT: 'CLIENT'
}

const Icons = {
  Overview: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
    </svg>
  ),
  Agents: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
    </svg>
  ),
  SubAccounts: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16l-4-4m0 0l4-4m-4 4h18M17 8l4 4m0 0l-4 4m4-4H3" />
    </svg>
  ),
  Voice: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
    </svg>
  ),
  Users: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  ),
  Agency: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
    </svg>
  ),
  Analytics: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  ),
  Settings: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  Moon: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
    </svg>
  ),
  Sun: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  ),
  Phone: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
    </svg>
  ),
  Twilio: () => (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 0C5.381 0 0 5.381 0 12s5.381 12 12 12 12-5.381 12-12S18.619 0 12 0zm0 20.4c-4.636 0-8.4-3.764-8.4-8.4S7.364 3.6 12 3.6s8.4 3.764 8.4 8.4-3.764 8.4-8.4 8.4zm3.6-11.4c0 .993-.807 1.8-1.8 1.8s-1.8-.807-1.8-1.8.807-1.8 1.8-1.8 1.8.807 1.8 1.8zm-5.4 0c0 .993-.807 1.8-1.8 1.8S6.6 9.993 6.6 9s.807-1.8 1.8-1.8 1.8.807 1.8 1.8zm5.4 5.4c0 .993-.807 1.8-1.8 1.8s-1.8-.807-1.8-1.8.807-1.8 1.8-1.8 1.8.807 1.8 1.8zm-5.4 0c0 .993-.807 1.8-1.8 1.8s-1.8-.807-1.8-1.8.807-1.8 1.8-1.8 1.8.807 1.8 1.8z"/>
    </svg>
  ),
  SubAccounts: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
  ),
  Logs: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  Reports: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-6h13M9 11V5a2 2 0 012-2h7a2 2 0 012 2v14a2 2 0 01-2 2h-7a2 2 0 01-2-2v-2M5 13l4 4-4 4" />
    </svg>
  ),
  Wallet: () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
    </svg>
  ),
  Credits: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  Rates: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
    </svg>
  ),
  CreateAgent: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
    </svg>
  ),
  Support: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  ),
  Chatbot: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
    </svg>
  ),
  Payments: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
    </svg>
  ),
  Invoice: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  Training: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </svg>
  ),
  ScheduledCalls: () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  WhatsApp: () => (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
    </svg>
  ),
}

export default function DashboardLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout, isImpersonating, switchBack, switchAccount, branding, isTeamMember, teamMember } = useAuth()
  const { darkMode, toggleDarkMode } = useTheme()
  const { t, language, toggleLanguage } = useLanguage()
  const [switchingBack, setSwitchingBack] = useState(false)
  // Sub-accounts switcher (floating panel)
  const [subAccountsOpen, setSubAccountsOpen] = useState(false)
  const [subAccounts, setSubAccounts] = useState([])
  const [subAccountsLoading, setSubAccountsLoading] = useState(false)
  const [subAccountsError, setSubAccountsError] = useState('')
  const [switchingTo, setSwitchingTo] = useState(null)
  const [balances, setBalances] = useState({ twilio: null, vapi: null })
  const [openaiBalance, setOpenaiBalance] = useState(null)
  const [userCredits, setUserCredits] = useState(null)
  const [showCreditModal, setShowCreditModal] = useState(false)
  // Back from AZUL's page (?compra=<purchase>&estado=aprobada|declinada|cancelada).
  // Unlike Stripe, AZUL also sends the buyer back when the bank says no, so the
  // outcome has to be said here. The credits themselves arrive by webhook.
  const [azulReturn, setAzulReturn] = useState(() => {
    const q = new URLSearchParams(window.location.search)
    return q.get('compra') ? q.get('estado') : null
  })
  useEffect(() => {
    if (!azulReturn) return
    navigate(location.pathname, { replace: true }) // a reload must not repeat the message
    if (azulReturn !== 'aprobada') return
    const timer = setTimeout(() => fetchCredits(), 2500)
    return () => clearTimeout(timer)
  }, [])
  // Does this account bill with tax? It is the only thing the Facturas entry
  // needs, and GET /api/invoices already answers it, so the flag is read from
  // there instead of growing a second endpoint for one boolean.
  //
  // ONCE, ON MOUNT, and with limit=1 so the sidebar never pulls a payments
  // page it does not render: the answer changes only when the OWNER edits the
  // partner's invoicing profile, which a reload picks up. Starts false, so the
  // entry appears when the answer lands rather than flashing for everyone.
  const [billsWithTax, setBillsWithTax] = useState(false)
  useEffect(() => {
    fetchBalances()
    fetchCredits()
    fetchOpenaiBalance()
  }, [location.pathname])

  useEffect(() => {
    invoicesAPI.list(1)
      .then(({ data }) => setBillsWithTax(!!data?.billsWithTax))
      // Not an error worth surfacing in a sidebar: the entry simply stays
      // hidden, which is the right answer for almost every account.
      .catch(() => setBillsWithTax(false))
  }, [user?.id])

  // Poll credits every 30s so sidebar stays up to date after calls
  useEffect(() => {
    const interval = setInterval(fetchCredits, 30000)
    return () => clearInterval(interval)
  }, [])

  // Listen for credits update event
  useEffect(() => {
    const handleCreditsUpdate = () => {
      console.log('creditsUpdated event received, fetching credits...')
      fetchCredits()
    }
    window.addEventListener('creditsUpdated', handleCreditsUpdate)
    return () => window.removeEventListener('creditsUpdated', handleCreditsUpdate)
  }, [])

  const fetchBalances = async () => {
    try {
      const response = await twilioAPI.getBalances()
      setBalances(response.data)
    } catch (err) {
      // Silently fail - balances are optional
    }
  }

  const fetchOpenaiBalance = async () => {
    try {
      const response = await platformSettingsAPI.getOpenaiBalance()
      setOpenaiBalance(response.data?.remaining ?? null)
    } catch (err) {
      // 403 for non-owners — silently leave hidden
    }
  }

  const fetchCredits = async () => {
    try {
      const response = await creditsAPI.list()
      const users = response.data.users || []
      console.log('Sidebar fetchCredits - users:', users)
      console.log('Sidebar fetchCredits - looking for user id:', user?.id)
      // Find current user's credits
      const currentUser = users.find(u => u.id === user?.id)
      console.log('Sidebar fetchCredits - found user:', currentUser)
      if (currentUser) {
        console.log('Sidebar setting credits to:', currentUser.vapiCredits)
        setUserCredits(currentUser.vapiCredits)
      } else if (users.length > 0) {
        console.log('Sidebar setting credits to first user:', users[0].vapiCredits)
        setUserCredits(users[0].vapiCredits)
      }
    } catch (err) {
      console.error('Sidebar fetchCredits error:', err)
    }
  }

  const handleSwitchBack = async () => {
    setSwitchingBack(true)
    try {
      await switchBack()
      navigate('/dashboard')
    } catch (err) {
      console.error('Failed to switch back:', err)
    } finally {
      setSwitchingBack(false)
    }
  }

  const openSubAccounts = async () => {
    setSubAccountsOpen(true)
    setSubAccountsError('')
    setSubAccountsLoading(true)
    try {
      const { data } = await authAPI.getAccessibleAccounts()
      setSubAccounts(data.accounts || data || [])
    } catch (err) {
      setSubAccountsError(err.response?.data?.error || 'No se pudieron cargar las sub-cuentas')
    } finally {
      setSubAccountsLoading(false)
    }
  }

  const handleSwitchTo = async (accountId) => {
    setSwitchingTo(accountId)
    setSubAccountsError('')
    try {
      await switchAccount(accountId)
      setSubAccountsOpen(false)
      navigate('/dashboard')
    } catch (err) {
      setSubAccountsError(err.response?.data?.error || 'No se pudo cambiar de cuenta')
    } finally {
      setSwitchingTo(null)
    }
  }

  const getActiveTab = () => {
    const path = location.pathname
    if (path === '/dashboard') return 'overview'
    if (path.startsWith('/dashboard/agent/')) return 'agents'
    if (path.startsWith('/dashboard/chatbot/')) return 'chatbots'
    if (path.startsWith('/dashboard/reports')) return 'reports'
    const tab = path.replace('/dashboard/', '')
    return tab || 'overview'
  }

  const activeTab = getActiveTab()

  const allMenuSections = [
    {
      title: t('sidebar.sectionDashboard'),
      items: [
        { id: 'overview', path: '/dashboard', label: t('sidebar.overview'), icon: Icons.Overview, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'analytics', path: '/dashboard/analytics', label: t('sidebar.analytics'), icon: Icons.Analytics, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'sub-accounts', label: t('sidebar.subAccounts'), icon: Icons.SubAccounts, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY], isSubAccounts: true },
      ]
    },
    {
      title: t('sidebar.sectionAgents'),
      featureKey: 'voiceAgents',
      items: [
        { id: 'agents', path: '/dashboard/agents', label: t('sidebar.myAgents'), icon: Icons.Agents, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'voice-library', path: '/dashboard/voice-library', label: t('sidebar.voiceLibrary'), icon: Icons.Voice, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'create-agent', label: t('sidebar.createAgent'), icon: Icons.CreateAgent, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT], isAction: true },
      ]
    },
    {
      title: t('sidebar.sectionChatbots') || 'Chatbots',
      featureKey: 'chatbots',
      items: [
        { id: 'chatbots', path: '/dashboard/chatbots', label: t('sidebar.myChatbots') || 'My Chatbots', icon: Icons.Chatbot, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'create-chatbot', label: t('sidebar.createChatbot') || 'Create Chatbot', icon: Icons.CreateAgent, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT], isAction: true, actionType: 'chatbot' },
      ]
    },
    {
      title: t('sidebar.sectionReports') || 'Reports',
      items: [
        { id: 'reports', path: '/dashboard/reports', label: t('sidebar.reports') || 'Reports', icon: Icons.Reports, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
      ]
    },
    {
      title: t('sidebar.sectionManagement'),
      items: [
        { id: 'accounts', path: '/dashboard/accounts', label: t('sidebar.accounts'), icon: Icons.SubAccounts, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY] },
        { id: 'payments', path: '/dashboard/payments', label: t('sidebar.payments'), icon: Icons.Payments, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY] },
        { id: 'billing-periods', path: '/dashboard/billing-periods', label: 'Períodos y reportes', icon: Icons.Reports, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'other-charges', path: '/dashboard/other-charges', label: 'Otros cobros', icon: Icons.Payments, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'budgets', path: '/dashboard/budgets', label: 'Presupuestos', icon: Icons.Payments, featureKey: 'budgets', roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        // Hidden for every account that does not bill with tax: it would have
        // no invoices and never will, so the entry would advertise a dead page.
        { id: 'invoices', path: '/dashboard/invoices', label: 'Facturas', icon: Icons.Invoice, featureKey: 'invoices', roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'chatbot-costs', path: '/dashboard/chatbot-costs', label: 'Chatbot Costs', icon: Icons.Chatbot, roles: [ROLES.OWNER] },
      ]
    },
    {
      title: t('sidebar.sectionPhone'),
      featureKey: 'voiceAgents',
      items: [
        { id: 'twilio-setup', path: '/dashboard/twilio-setup', label: t('sidebar.twilioSetup'), icon: Icons.Twilio, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'phone-numbers', path: '/dashboard/phone-numbers', label: t('sidebar.phoneNumbers'), icon: Icons.Phone, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
      ]
    },
    {
      title: t('sidebar.sectionTutorials'),
      items: [
        { id: 'tutorials/en', path: '/dashboard/tutorials/en', label: t('sidebar.tutorialsEnglish'), icon: Icons.Training, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'tutorials/es', path: '/dashboard/tutorials/es', label: t('sidebar.tutorialsSpanish'), icon: Icons.Training, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
      ]
    },
    {
      title: t('sidebar.sectionSystem'),
      items: [
        { id: 'call-logs', path: '/dashboard/call-logs', label: t('sidebar.callLogs'), icon: Icons.Logs, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'message-logs', path: '/dashboard/message-logs', label: t('sidebar.messageLogs'), icon: Icons.Chatbot, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'scheduled-calls', path: '/dashboard/scheduled-calls', label: t('sidebar.scheduledCalls'), icon: Icons.ScheduledCalls, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'settings', path: '/dashboard/settings', label: t('sidebar.settings'), icon: Icons.Settings, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'credentials', path: '/dashboard/credentials', label: t('sidebar.credentials') || 'Credenciales', icon: Icons.Settings, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
        { id: 'support', path: '/dashboard/support', label: t('sidebar.support'), icon: Icons.Support, roles: [ROLES.OWNER, ROLES.WHITELABEL, ROLES.AGENCY, ROLES.CLIENT] },
      ]
    }
  ]

  // Filter out disabled feature sections and items
  const passesFeatureKey = (key) => {
    if (!key) return true
    if (key === 'voiceAgents') return user?.voiceAgentsEnabled !== false
    if (key === 'chatbots') return user?.chatbotsEnabled !== false
    if (key === 'crm') return user?.crmEnabled === true
    if (key === 'agentGenerator') return user?.agentGeneratorEnabled === true
    // Managers always see it (to set up their accounts); everyone else only when
    // budgets are on for them or for a partner above them.
    if (key === 'budgets') return ['OWNER', 'WHITELABEL', 'AGENCY'].includes(user?.role) || user?.budgetsActive === true
    // Managers always see it, like budgets: a partner issuing invoices to its
    // clients needs to reach this page to check and support them, and the OWNER
    // needs it to verify the feature at all. A plain client only sees it once
    // its own account actually bills with tax.
    if (key === 'invoices') return ['OWNER', 'WHITELABEL', 'AGENCY'].includes(user?.role) || billsWithTax === true
    return true
  }

  // Admin-controlled hidden menu items: the account's own hidden set, plus (for
  // team members) the per-team-member hidden set — union of both.
  const hiddenSet = (() => {
    const parse = (s) => { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : [] } catch { return [] } }
    const ids = [...parse(user?.hiddenSections)]
    if (isTeamMember) ids.push(...parse(teamMember?.hiddenSections))
    return new Set(ids)
  })()

  const menuSections = allMenuSections
    .filter(section => passesFeatureKey(section.featureKey))
    .map(section => ({
      ...section,
      items: section.items.filter(item => passesFeatureKey(item.featureKey) && !hiddenSet.has(item.id))
    }))
    .filter(section => section.items.length > 0)

  // Block direct URL access to hidden sections: if the current path belongs to a
  // hidden item, redirect to the dashboard home.
  useEffect(() => {
    if (hiddenSet.size === 0) return
    const hiddenPaths = allMenuSections
      .flatMap(s => s.items)
      .filter(it => it.path && hiddenSet.has(it.id))
      .map(it => it.path)
    const p = location.pathname
    const blocked = hiddenPaths.some(hp => p === hp || p.startsWith(hp + '/'))
    if (blocked) navigate('/dashboard', { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, user?.hiddenSections])

  return (
    <div className={`flex h-screen ${darkMode ? 'dark' : ''}`}>
      {/* Sidebar */}
      <div className="w-64 h-screen bg-white dark:bg-dark-sidebar border-r border-gray-200 dark:border-dark-border flex flex-col flex-shrink-0">
        {/* Logo */}
        <div className="p-4 border-b border-gray-200 dark:border-dark-border">
          {/* An account without a brand of its own gets the platform's
              animated logo; one with only a name keeps the small icon. */}
          {branding?.ready && !branding?.companyLogo && !branding?.companyName ? (
            <div className="flex items-center gap-3">
              <BrandLogo width={116} />
              <div className="min-w-0">
                <h1 className="text-xl font-extrabold tracking-wide leading-none text-primary-600 dark:text-primary-400">
                  {DEFAULT_BRAND_SHORT_NAME}
                </h1>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 whitespace-nowrap">
                  {branding?.companyTagline || DEFAULT_BRAND_TAGLINE}
                </p>
              </div>
            </div>
          ) : (
          <div className="flex items-center gap-3">
            {(branding?.companyLogo || branding?.ready) ? (
              <img
                src={branding?.companyLogo || DEFAULT_BRAND_LOGO}
                alt="Company logo"
                className="w-8 h-8 rounded-lg object-contain bg-white dark:bg-dark-hover"
                onError={(e) => { e.target.style.display = 'none' }}
              />
            ) : null}
            <div>
              <h1 className="text-xl font-bold text-primary-600 dark:text-primary-400">
                {branding?.companyName || DEFAULT_BRAND_NAME}
              </h1>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {branding?.companyTagline || DEFAULT_BRAND_TAGLINE}
              </p>
            </div>
          </div>
          )}
        </div>

        {/* Account Balances */}
        {(balances.twilio !== null || balances.vapi !== null || userCredits !== null || openaiBalance !== null) && (
          <div className="px-4 py-3 border-b border-gray-200 dark:border-dark-border">
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mb-2">
              <Icons.Wallet />
              <span className="font-medium">Account Balances</span>
            </div>
            <div className="space-y-1">
              {userCredits !== null && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600 dark:text-gray-400">{branding.creditsLabel || 'Credits'}</span>
                  <div className="flex items-center gap-1.5">
                    <span className={`font-medium ${userCredits <= 0 ? 'text-red-500' : 'text-green-500'}`}>
                      ${userCredits?.toFixed(2) || '0.00'}
                    </span>
                    <button
                      onClick={() => setShowCreditModal(true)}
                      title={t('sidebar.addCredits') || 'Add Credits'}
                      className="w-5 h-5 rounded-full bg-green-500 hover:bg-green-600 text-white flex items-center justify-center text-xs font-bold transition-colors leading-none"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
              {balances.twilio !== null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600 dark:text-gray-400">Twilio</span>
                  <span className={`font-medium ${balances.twilio < 10 ? 'text-red-500' : 'text-green-500'}`}>
                    ${balances.twilio?.toFixed(2) || '0.00'}
                  </span>
                </div>
              )}
              {balances.vapi !== null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600 dark:text-gray-400">VAPI</span>
                  <span className={`font-medium ${balances.vapi < 10 ? 'text-red-500' : 'text-green-500'}`}>
                    ${balances.vapi?.toFixed(2) || '0.00'}
                  </span>
                </div>
              )}
              {openaiBalance !== null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600 dark:text-gray-400">OpenAI</span>
                  <span className={`font-medium ${openaiBalance < 5 ? 'text-red-500' : 'text-green-500'}`}>
                    ${openaiBalance?.toFixed(2) || '0.00'}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-4">
          {menuSections.map((section) => {
            const visibleItems = section.items.filter(item => item.roles.includes(user?.role))
            if (visibleItems.length === 0) return null

            return (
              <div key={section.title} className="mb-6">
                <h2 className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">
                  {section.title}
                </h2>
                <ul className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon
                    const isActive = activeTab === item.id

                    if (item.isSubAccounts) {
                      return (
                        <li key={item.id}>
                          <button
                            onClick={openSubAccounts}
                            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-dark-hover"
                          >
                            <Icon />
                            {item.label}
                          </button>
                        </li>
                      )
                    }

                    if (item.isAction) {
                      return (
                        <li key={item.id}>
                          <button
                            onClick={async () => {
                              try {
                                if (item.actionType === 'chatbot') {
                                  const response = await chatbotsAPI.create({
                                    name: 'New Chatbot',
                                    chatbotType: 'standard',
                                    outputType: 'respond_to_webhook',
                                    config: {
                                      modelProvider: 'openai',
                                      modelName: 'gpt-4o',
                                      systemPrompt: 'You are a helpful assistant.',
                                      firstMessage: 'Hello! How can I help you today?'
                                    }
                                  })
                                  navigate(`/dashboard/chatbot/${response.data.chatbot.id}`)
                                } else {
                                  const response = await agentsAPI.create({
                                    name: 'New Agent',
                                    agentType: 'outbound',
                                    config: {
                                      agentType: 'outbound',
                                      modelProvider: 'openai',
                                      modelName: 'gpt-4o',
                                      voiceProvider: '11labs',
                                      voiceId: 'pFZP5JQG7iQjIQuC4Bku',
                                    }
                                  })
                                  navigate(`/dashboard/agent/${response.data.agent.id}`)
                                }
                              } catch (err) {
                                console.error('Failed to create:', err)
                              }
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-dark-hover"
                          >
                            <Icon />
                            {item.label}
                          </button>
                        </li>
                      )
                    }

                    return (
                      <li key={item.id}>
                        <button
                          onClick={() => navigate(item.path)}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                            isActive
                              ? 'bg-primary-600 text-white'
                              : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-dark-hover'
                          }`}
                        >
                          <Icon />
                          {item.label}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </nav>

        {/* Bottom section */}
        <div className="p-4 border-t border-gray-200 dark:border-dark-border">
          {/* Language toggle */}
          <button
            onClick={toggleLanguage}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-dark-hover mb-2"
          >
            <span className="flex items-center gap-3">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
              </svg>
              {language === 'en' ? 'English' : 'Español'}
            </span>
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-gray-200 dark:bg-dark-hover">
              {language.toUpperCase()}
            </span>
          </button>

          {/* Dark mode toggle */}
          <button
            onClick={toggleDarkMode}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-dark-hover mb-3"
          >
            <span className="flex items-center gap-3">
              {darkMode ? <Icons.Moon /> : <Icons.Sun />}
              {darkMode ? 'Dark Mode' : 'Light Mode'}
            </span>
            <div className={`w-10 h-5 rounded-full p-0.5 transition-colors ${darkMode ? 'bg-primary-600' : 'bg-gray-300'}`}>
              <div className={`w-4 h-4 rounded-full bg-white transition-transform ${darkMode ? 'translate-x-5' : 'translate-x-0'}`} />
            </div>
          </button>

          {/* User info */}
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center text-white text-sm font-medium">
              {((isTeamMember ? teamMember?.name : user?.name) || user?.email || 'U')[0].toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                {isTeamMember ? teamMember?.name : (user?.name || user?.email)}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">{isTeamMember ? teamMember?.teamRole : user?.role}</p>
            </div>
            <button
              onClick={logout}
              className="text-gray-400 hover:text-red-500 transition-colors"
              title="Logout"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 bg-gray-50 dark:bg-dark-bg overflow-auto">
        {/* Impersonation Banner */}
        {isImpersonating && (
          <div className="bg-yellow-500 text-yellow-900 px-6 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              <span className="font-medium">
                Viewing as: <strong>{user?.name || user?.email}</strong> ({user?.role})
              </span>
            </div>
            <button
              onClick={handleSwitchBack}
              disabled={switchingBack}
              className="px-4 py-1.5 bg-yellow-600 hover:bg-yellow-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {switchingBack ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  Switching...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 15l-3-3m0 0l3-3m-3 3h8M3 12a9 9 0 1118 0 9 9 0 01-18 0z" />
                  </svg>
                  Switch Back
                </>
              )}
            </button>
          </div>
        )}

        {/* Pause Banners */}
        {user?.callsPaused && (
          <div className="bg-orange-500 text-white px-6 py-3 flex items-center gap-3">
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span className="text-sm font-medium">{t('common.callsPausedBanner')}</span>
          </div>
        )}
        {user?.messagesPaused && (
          <div className="bg-orange-500 text-white px-6 py-3 flex items-center gap-3">
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span className="text-sm font-medium">{t('common.messagesPausedBanner')}</span>
          </div>
        )}

        {azulReturn && (
          <div className={`px-6 py-3 flex items-center justify-between gap-3 text-sm font-medium ${azulReturn === 'aprobada'
            ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
            : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'}`}>
            <span>
              {azulReturn === 'aprobada' ? 'Pago aprobado por AZUL. Tu saldo se actualiza en unos segundos.'
                : azulReturn === 'cancelada' ? 'Cancelaste el pago. No se hizo ningún cargo.'
                  : 'El banco no aprobó el pago. Puedes intentarlo de nuevo.'}
            </span>
            <button onClick={() => setAzulReturn(null)} aria-label="Cerrar" className="px-2 text-lg leading-none">×</button>
          </div>
        )}

        {/* Page Content */}
        <Outlet />
      </div>

      {/* Floating Chat Assistant */}
      <ChatAssistant />

      {/* Floating notices: budget requests waiting on a decision, decisions on
          your own, and anything another app of yours posts to /api/notifications */}
      <NotificationToasts />

      {/* Add Credits Modal */}
      {showCreditModal && (
        <AddCreditsModal
          setShowCreditModal={setShowCreditModal}
          t={t}
          userRole={user?.role}
          onCreditsUpdated={() => fetchCredits()}
        />
      )}

      {/* Sub-accounts switcher panel */}
      {subAccountsOpen && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4" onClick={() => setSubAccountsOpen(false)}>
          <div className="bg-white dark:bg-dark-card rounded-xl border border-gray-200 dark:border-dark-border w-full max-w-md max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-dark-border">
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t('sidebar.subAccounts')}</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">{t('subAccounts.accessibleAccounts')}</p>
              </div>
              <button onClick={() => setSubAccountsOpen(false)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 text-2xl leading-none">&times;</button>
            </div>
            <div className="p-4 overflow-y-auto">
              {subAccountsError && (
                <div className="mb-3 bg-red-500/10 border border-red-500/30 text-red-500 px-3 py-2 rounded-lg text-sm">{subAccountsError}</div>
              )}
              {subAccountsLoading ? (
                <div className="flex justify-center py-10"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" /></div>
              ) : subAccounts.length === 0 ? (
                <div className="text-center py-10 text-gray-500 dark:text-gray-400 text-sm">{t('subAccounts.noAccountsAvailable')}</div>
              ) : (
                <ul className="space-y-2">
                  {subAccounts.map(acc => (
                    <li key={acc.id} className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 dark:border-dark-border">
                      <div className="w-9 h-9 rounded-full bg-primary-600/15 text-primary-600 dark:text-primary-400 flex items-center justify-center font-semibold flex-shrink-0">
                        {(acc.name || acc.email || '?').charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-gray-900 dark:text-white truncate">{acc.name || acc.email}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 truncate">{acc.email} · {acc.role}</div>
                      </div>
                      <button
                        onClick={() => handleSwitchTo(acc.id)}
                        disabled={switchingTo === acc.id}
                        className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5 flex-shrink-0"
                      >
                        {switchingTo === acc.id
                          ? <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />
                          : t('subAccounts.switch')}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Quick-pick amounts for buying credits. Any amount between min and max works.
const CREDIT_PRESETS = [10, 25, 50, 100]
// The processors a saved card can belong to, as clients know them.
const PROVIDER_NAMES = { stripe: 'Stripe', azul: 'AZUL' }

function AddCreditsModal({ setShowCreditModal, t, userRole, onCreditsUpdated }) {
  const { branding } = useAuth()
  // `enabled` turns false only when the account's billing could not be read.
  // Accounts that cannot pay by card (platform and manual billing) are told so
  // through ar.selfServiceDisabled instead.
  const [config, setConfig] = useState({ enabled: true, min: 1, max: 10000, presets: CREDIT_PRESETS })
  const [amount, setAmount] = useState(String(CREDIT_PRESETS[0]))
  const [loading, setLoading] = useState(true)
  const [buyLoading, setBuyLoading] = useState(false)
  const [payWith, setPayWith] = useState('') // '' = the account's first option
  const [error, setError] = useState('')
  // Auto-recharge + saved card
  const [ar, setAr] = useState({ enabled: false, threshold: '', amount: '', hasCard: false, min: 1, max: 10000 })
  // Monto escrito a mano para la compra que guarda la tarjeta AZUL (vacío = la mínima).
  const [azulMonto, setAzulMonto] = useState('')
  const [setupLoading, setSetupLoading] = useState(false)
  const [arSaving, setArSaving] = useState(false)
  const [rechargeLoading, setRechargeLoading] = useState(false)
  const [arMsg, setArMsg] = useState('')
  const [confirmRecharge, setConfirmRecharge] = useState(null) // amount pending confirmation
  // The quote behind the amount in that confirmation, when there is a tax.
  const [confirmQuote, setConfirmQuote] = useState(null)
  const [quoting, setQuoting] = useState(false)

  // What the amount in the field will really cost. ONE quote for BOTH buttons
  // under it, because both charge that same field: "Buy Credits" (hosted
  // checkout) and "Recargar ahora" (saved card, off-session).
  const amountQuote = useChargeQuote(amount, quoteCharge, { enabled: config.enabled && !ar.selfServiceDisabled })
  // What the automation will take every time it fires, and what it will credit.
  const autoRechargeQuote = useChargeQuote(ar.amount, quoteCharge, { enabled: (ar.hasCard || Object.values(ar.cards || {}).some((c) => c?.hasCard)) && ar.enabled })

  const fetchAr = () => creditsAPI.getAutoRecharge()
      .then(({ data }) => {
        setConfig(c => ({ ...c, enabled: true, min: data.min || 1, max: data.max || 10000 }))
        setAr({
          enabled: !!data.enabled,
          threshold: data.threshold ?? '',
          amount: data.amount ?? '',
          hasCard: !!data.hasCard,
          card: data.card || null,
          backupCard: data.backupCard || null,
          selfServiceDisabled: !!data.selfServiceDisabled,
          // AZUL keeps a card only from a purchase (the minimum one will do), so
          // Stripe gets a setup page and AZUL a minimum purchase.
          cardSetupSupported: data.cardSetupSupported !== false,
          provider: data.provider || null,
          paymentOptions: data.paymentOptions || [],
          // Every processor the account may use, with its saved cards, and which
          // one auto-recharge charges (the account's choice, else its main one).
          allowedProviders: data.allowedProviders || data.paymentOptions || [],
          cards: data.cards || {},
          autoRechargeProvider: data.autoRechargeProvider || null,
          chosenProvider: data.provider || null,
          azulCardPurchase: data.azulCardPurchase || null,
          manualTopUpBlocked: data.manualTopUpBlocked || null,
          lastError: data.lastError || null,
          disabledByFailures: !!data.disabledByFailures,
          failCount: data.failCount || 0,
          maxFails: data.maxFails || 3,
          pending: data.pending || null,
          min: data.min || 1,
          max: data.max || 10000,
        })
      })

  useEffect(() => {
    fetchAr()
      .catch(() => setConfig(c => ({ ...c, enabled: false })))
      .finally(() => setLoading(false))
  }, [])

  const handleBuy = async () => {
    const num = parseFloat(amount)
    if (!Number.isFinite(num) || num < config.min || num > config.max) {
      setError(`Ingresa un monto entre $${config.min} y $${config.max}.`)
      return
    }
    setBuyLoading(true)
    setError('')
    try {
      const { data } = await creditsAPI.purchase(num, payWith || undefined)
      // Stripe and AZUL both return a hosted page: leave the app and come back
      // through the ?checkout=success redirect.
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create checkout')
    } finally {
      setBuyLoading(false)
    }
  }

  // Stripe vaults a card on its own setup page with no charge. AZUL cannot: its
  // card is saved through a purchase on AZUL's page, here the minimum one, which
  // goes to the balance like any other.
  const handleAddCard = async (provider = 'stripe') => {
    setSetupLoading(provider)
    setError('')
    try {
      let monto
      if (provider === 'azul' && String(azulMonto).trim() !== '') {
        monto = parseFloat(azulMonto)
        if (!Number.isFinite(monto) || monto < (ar.min || 1) || monto > (ar.max || 10000)) {
          setError(`El monto debe estar entre $${ar.min || 1} y $${ar.max || 10000}.`)
          setSetupLoading(false)
          return
        }
      }
      const { data } = provider === 'azul' ? await creditsAPI.azulCard(undefined, monto) : await creditsAPI.setupCard()
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to start card setup')
    } finally {
      setSetupLoading(false)
    }
  }

  const handleSaveAr = async () => {
    if (ar.enabled) {
      const th = parseFloat(ar.threshold)
      const amt = parseFloat(ar.amount)
      if (!Number.isFinite(th) || th < 0) { setError('Ingresa un umbral válido (0 o mayor).'); return }
      if (!Number.isFinite(amt) || amt < ar.min || amt > ar.max) {
        setError(`El monto de recarga debe estar entre $${ar.min} y $${ar.max}.`); return
      }
    }
    setArSaving(true)
    setError('')
    try {
      const payload = { enabled: ar.enabled }
      if (ar.enabled) {
        payload.threshold = parseFloat(ar.threshold)
        payload.amount = parseFloat(ar.amount)
      }
      // Which processor's card auto-recharge charges, only when there is a choice
      // and it changed: an account that never picks one keeps its main processor.
      if ((ar.allowedProviders || []).length > 1 && ar.chosenProvider && ar.chosenProvider !== (ar.autoRechargeProvider || ar.provider)) {
        payload.provider = ar.chosenProvider
      }
      await creditsAPI.updateAutoRecharge(payload)
      setArMsg(t('credits.autoRechargeSaved') || 'Auto-recarga actualizada.')
      // Switching auto-recharge on below the threshold makes it charge on its own
      // within minutes; refresh so the manual buttons pause right away.
      fetchAr().catch(() => {})
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save auto-recharge')
    } finally {
      setArSaving(false)
    }
  }

  // "Recharge now" uses the top amount field (same as Buy Credits) and asks for
  // confirmation before charging the saved card off-session.
  const requestRecharge = async () => {
    const amt = parseFloat(amount)
    if (!Number.isFinite(amt) || amt < config.min || amt > config.max) {
      setError(`Ingresa un monto entre $${config.min} y $${config.max}.`); return
    }
    setError('')
    // The confirmation is the last thing read before money moves, so it asks
    // for its OWN quote rather than trusting the debounced one, which may
    // still be in flight for an amount typed a second ago — the one case where
    // a stale breakdown would let the surprise through.
    //
    // A FAILED QUOTE MUST NEVER BLOCK A PAYMENT: the catch leaves confirmQuote
    // null and the dialog then reads exactly as it did before this existed.
    setQuoting(true)
    let quote = null
    try { quote = await quoteCharge(amt) } catch { quote = null }
    setQuoting(false)
    setConfirmQuote(quote)
    setConfirmRecharge(amt)
  }

  const confirmRechargeNow = async () => {
    const amt = confirmRecharge
    setConfirmRecharge(null)
    setConfirmQuote(null)
    setRechargeLoading(true)
    setError('')
    try {
      const { data } = await creditsAPI.rechargeNow(amt, oneClickProvider || undefined)
      // Stripe settles on the spot; a charge still processing confirms by webhook.
      setArMsg(data?.settled
        ? (t('credits.rechargeDone') || 'Pago aprobado. Tus créditos ya están acreditados.')
        : (t('credits.rechargeProcessing') || 'Cobro en proceso. Los créditos aparecerán en breve.'))
      if (onCreditsUpdated) setTimeout(onCreditsUpdated, data?.settled ? 500 : 3000)
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to charge saved card')
    } finally {
      setRechargeLoading(false)
    }
  }

  const closeModal = () => setShowCreditModal(false)

  // "Recargar ahora" charges the saved card of the processor picked above (the
  // first option when there is no picker), so the button follows the picker.
  const oneClickProvider = payWith || ar.paymentOptions?.[0] || ar.provider
  const oneClickHasCard = !!ar.cards?.[oneClickProvider]?.hasCard
  const anyCard = (ar.allowedProviders || []).some((p) => ar.cards?.[p]?.hasCard)

  return (
    <>
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) closeModal() }}>
      <div className="bg-white dark:bg-dark-card rounded-2xl shadow-2xl w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-dark-border">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{branding.creditsLabel ? `+ ${branding.creditsLabel}` : (t('sidebar.addCredits') || 'Add Credits')}</h2>
          <button onClick={closeModal} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {error && (
            <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-400 text-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
            </div>
          ) : !config.enabled ? (
            <div className="text-center py-6">
              <svg className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm text-gray-600 dark:text-gray-400">{t('settings.contactAdminCredits')}</p>
            </div>
          ) : ar.selfServiceDisabled ? (
            <div className="p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg text-sm text-blue-800 dark:text-blue-300">
              Tu proveedor gestiona el saldo de tu cuenta. Para recargar créditos, contáctalo directamente.
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                {t('credits.buyCreditsDesc') || 'Enter the amount you want to add. $1 = 1 credit.'}
              </p>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {t('credits.creditAmount') || 'Amount (USD)'}
              </label>
              <div className="relative mb-3">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400 dark:text-gray-500">$</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={config.min}
                  max={config.max}
                  step="1"
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); setError('') }}
                  placeholder={String(config.min)}
                  disabled={buyLoading}
                  className="w-full pl-7 pr-3 py-2.5 rounded-lg bg-white dark:bg-dark-bg border border-gray-300 dark:border-dark-border text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 disabled:opacity-50"
                />
              </div>
              <p className="text-xs text-gray-400 dark:text-gray-500 mb-4">
                {t('credits.minCreditAmount') || `Min $${config.min}, max $${config.max}`}
              </p>
              {config.presets.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-5">
                  {config.presets.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => { setAmount(String(preset)); setError('') }}
                      disabled={buyLoading}
                      className="px-3 py-1.5 text-sm rounded-lg border border-gray-200 dark:border-dark-border text-gray-700 dark:text-gray-300 hover:border-primary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors disabled:opacity-50"
                    >
                      ${preset}
                    </button>
                  ))}
                </div>
              )}
              {/* What the two buttons below will really take off the card. Both
                  charge the amount above, so one breakdown serves both. */}
              {amountQuote.quote?.taxAmount > 0 && (
                <div className="mb-4">
                  <ChargeBreakdown {...amountQuote} />
                </div>
              )}
              {/* While auto-recharge is about to charge (or is charging) the card, a
                  manual top-up would charge it twice — so both buttons wait. */}
              {ar.manualTopUpBlocked && (
                <div className="mb-3 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 text-xs">
                  {ar.manualTopUpBlocked}
                </div>
              )}
              <PaymentMethodPicker options={ar.paymentOptions} value={payWith} onChange={setPayWith} disabled={buyLoading} />
              {/* Buy (hosted checkout) + Recharge now (saved card) — both use the amount above */}
              <div className={`flex gap-2 ${ar.hasCard ? '' : ''}`}>
                <button
                  onClick={handleBuy}
                  disabled={buyLoading || !amount || !!ar.manualTopUpBlocked}
                  className="flex-1 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {buyLoading ? (
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                  ) : (
                    <>{t('credits.buyCredits') || 'Buy Credits'}</>
                  )}
                </button>
                {/* One click on the saved card of the processor picked above */}
                {oneClickHasCard && (
                  <button
                    onClick={requestRecharge}
                    disabled={rechargeLoading || quoting || !amount || !!ar.manualTopUpBlocked}
                    title={t('credits.rechargeNowHint') || 'Cobra el monto de arriba a tu tarjeta guardada'}
                    className="flex-1 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {(rechargeLoading || quoting) && <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>}
                    {t('credits.rechargeNowBtn') || 'Recargar ahora'}
                  </button>
                )}
              </div>

              {/* ── Auto-recharge / saved card ── */}
              <div className="mt-5 pt-5 border-t border-gray-200 dark:border-dark-border">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                    {t('credits.autoRecharge') || 'Auto-recarga'}
                  </h3>
                  <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${ar.hasCard ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400' : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'}`}>
                    {ar.hasCard && ar.allowedProviders?.length > 1 && ar.provider ? `${PROVIDER_NAMES[ar.provider] || ar.provider} · ` : ''}
                    {ar.hasCard ? (ar.card ? cardLabel(ar.card) : (t('credits.cardOnFile') || 'Tarjeta guardada')) : (t('credits.noCard') || 'Sin tarjeta')}
                  </span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
                  {t('credits.autoRechargeDesc') || 'Cuando tu saldo baje del umbral, cobramos tu tarjeta guardada automáticamente.'}
                </p>

                {arMsg && (
                  <div className="mb-3 p-2.5 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg text-green-700 dark:text-green-400 text-xs">
                    {arMsg}
                  </div>
                )}

                {/* Last decline — why the card failed */}
                {ar.lastError && (
                  <div className="mb-3 p-2.5 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-xs">
                    <p className="font-semibold text-red-800 dark:text-red-300">
                      {ar.disabledByFailures ? 'Auto-recarga desactivada: tarjeta rechazada' : 'Tu tarjeta fue rechazada'}
                    </p>
                    <p className="text-red-700 dark:text-red-400 mt-0.5">{ar.lastError}</p>
                    <p className="text-red-600 dark:text-red-500 mt-0.5">
                      {ar.disabledByFailures
                        ? `Se intentó ${ar.failCount} veces. Cambia la tarjeta y vuelve a activar.`
                        : `Intento ${ar.failCount} de ${ar.maxFails}.`}
                    </p>
                  </div>
                )}

                {/* Charge stuck in "pending" — accepted but no webhook came back */}
                {ar.pending && (
                  <div className="mb-3 p-2.5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg text-xs">
                    <p className="font-semibold text-amber-800 dark:text-amber-300">Cobro en proceso sin confirmar</p>
                    <p className="text-amber-700 dark:text-amber-400 mt-0.5">
                      ${ar.pending.amount} lleva {ar.pending.ageMinutes} min sin respuesta del proveedor de pago. {ar.provider === 'azul' ? 'Se revisa sola con AZUL en unos minutos.' : 'Si supera 30 min, revisa que el webhook de Stripe esté configurado.'}
                    </p>
                  </div>
                )}

                {/* Saved cards: one row per processor the account may use, each
                    with its own way to add a card. */}
                <div className="space-y-2 mb-3">
                  {(ar.allowedProviders || []).map((p) => {
                    const c = ar.cards?.[p] || {}
                    return (
                      <div key={p} className="p-2.5 rounded-lg border border-gray-200 dark:border-dark-border">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">{PROVIDER_NAMES[p] || p}</span>
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            {c.hasCard ? (c.card ? cardLabel(c.card) : (t('credits.cardOnFile') || 'Tarjeta guardada')) : (t('credits.noCard') || 'Sin tarjeta')}
                          </span>
                        </div>
                        {p === 'azul' ? (
                          <>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                              AZUL no guarda una tarjeta sin cobrar: tu tarjeta AZUL se guarda al pagar tu próxima compra de créditos con AZUL (pago seguro en la página de AZUL).
                            </p>
                            {ar.azulCardPurchase && (
                              <>
                                <button
                                  onClick={() => handleAddCard('azul')}
                                  disabled={!!setupLoading || !!ar.manualTopUpBlocked}
                                  className="mt-2 w-full py-2 border border-primary-500 text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                  {setupLoading === 'azul' && <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-primary-500"></div>}
                                  {String(azulMonto).trim() !== ''
                                    ? `${c.hasCard ? 'Cambiar' : 'Agregar'} tarjeta AZUL comprando $${azulMonto}`
                                    : (c.hasCard ? 'Cambiar tarjeta AZUL con una compra mínima' : 'Agregar tarjeta AZUL con una compra mínima')}
                                </button>
                                <label className="mt-2 flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                                  <span>Monto a cargar (opcional, USD)</span>
                                  <input
                                    type="number" min={ar.min || 1} max={ar.max || 10000} step="0.01" inputMode="decimal"
                                    value={azulMonto}
                                    onChange={(e) => setAzulMonto(e.target.value)}
                                    placeholder={Number(ar.azulCardPurchase.amount).toFixed(2)}
                                    className="w-24 px-2 py-1 border border-gray-300 dark:border-dark-border rounded bg-white dark:bg-dark-card text-gray-900 dark:text-white text-xs"
                                  />
                                </label>
                                <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                                  Se cobran ${String(azulMonto).trim() !== '' ? Number(azulMonto || 0).toFixed(2) : Number(ar.azulCardPurchase.amount).toFixed(2)} (más impuestos, si aplican) y ese monto se suma a tu saldo. Vacío = la compra mínima.
                                </p>
                              </>
                            )}
                          </>
                        ) : (
                          <button
                            onClick={() => handleAddCard('stripe')}
                            disabled={!!setupLoading}
                            className="mt-2 w-full py-2 border border-primary-500 text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                          >
                            {setupLoading === 'stripe' && <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-primary-500"></div>}
                            {c.hasCard ? (t('credits.changeCard') || 'Cambiar tarjeta') : (t('credits.addCard') || 'Agregar tarjeta')}
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>

                {anyCard && (
                  <div className="space-y-3">
                    {/* Which card auto-recharge charges, when there is more than one processor */}
                    {ar.allowedProviders.length > 1 && (
                      <fieldset>
                        <legend className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1.5">Cobrar la auto-recarga con</legend>
                        <div className="grid grid-cols-2 gap-2">
                          {ar.allowedProviders.map((p) => {
                            const has = !!ar.cards?.[p]?.hasCard
                            return (
                              <label key={p} className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm ${ar.chosenProvider === p ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20' : 'border-gray-200 dark:border-dark-border'} ${has ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                                <input
                                  type="radio"
                                  name="auto-recharge-provider"
                                  value={p}
                                  checked={ar.chosenProvider === p}
                                  disabled={!has}
                                  onChange={() => { setAr(s => ({ ...s, chosenProvider: p })); setError('') }}
                                  className="text-primary-600 focus:ring-primary-500"
                                />
                                <span className="text-gray-800 dark:text-gray-200">{PROVIDER_NAMES[p] || p}</span>
                              </label>
                            )
                          })}
                        </div>
                        {ar.chosenProvider === 'azul' && ar.paymentOptions[0] === 'stripe' && (
                          <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">Con AZUL se cobra en pesos (RD$), a la tasa de venta del Banco Central.</p>
                        )}
                      </fieldset>
                    )}

                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={ar.enabled}
                        onChange={(e) => setAr(s => ({ ...s, enabled: e.target.checked }))}
                        className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="text-sm text-gray-700 dark:text-gray-300">
                        {t('credits.enableAutoRecharge') || 'Activar auto-recarga'}
                      </span>
                    </label>

                    {ar.enabled && (
                      <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                            {t('credits.thresholdShort') || 'Recargar si baja de'}
                          </label>
                          <div className="relative">
                            <span className="absolute inset-y-0 left-0 flex items-center pl-2.5 text-gray-400 text-sm">$</span>
                            <input
                              type="number" inputMode="decimal" min="0" step="1"
                              value={ar.threshold}
                              onChange={(e) => { setAr(s => ({ ...s, threshold: e.target.value })); setError('') }}
                              className="w-full pl-6 pr-2 py-2 rounded-lg bg-white dark:bg-dark-bg border border-gray-300 dark:border-dark-border text-gray-900 dark:text-white text-sm focus:outline-none focus:border-primary-500"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                            {t('credits.rechargeAmountShort') || 'Monto a recargar'}
                          </label>
                          <div className="relative">
                            <span className="absolute inset-y-0 left-0 flex items-center pl-2.5 text-gray-400 text-sm">$</span>
                            <input
                              type="number" inputMode="decimal" min={ar.min} max={ar.max} step="1"
                              value={ar.amount}
                              onChange={(e) => { setAr(s => ({ ...s, amount: e.target.value })); setError('') }}
                              className="w-full pl-6 pr-2 py-2 rounded-lg bg-white dark:bg-dark-bg border border-gray-300 dark:border-dark-border text-gray-900 dark:text-white text-sm focus:outline-none focus:border-primary-500"
                            />
                          </div>
                        </div>
                      </div>
                      {/* What the automation will take each time it fires, and
                          what it will credit — the client never sees this
                          charge happen, so it has to be legible before it is
                          switched on. */}
                      {autoRechargeQuote.quote?.taxAmount > 0 && (
                        <div>
                          <ChargeBreakdown {...autoRechargeQuote} />
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                            Cada recarga automática cobrará el total a tu tarjeta y acreditará el subtotal a tu saldo.
                          </p>
                        </div>
                      )}
                      </>
                    )}

                    <button
                      onClick={handleSaveAr}
                      disabled={arSaving}
                      className="w-full py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                    >
                      {arSaving ? (t('common.updating') || 'Guardando...') : (t('common.save') || 'Guardar')}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>

    {/* Confirm off-session charge */}
    {confirmRecharge != null && (
      <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) { setConfirmRecharge(null); setConfirmQuote(null) } }}>
        <div className="bg-white dark:bg-dark-card rounded-2xl shadow-2xl w-full max-w-sm p-5 max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain" onClick={(e) => e.stopPropagation()}>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-2">
            {t('credits.confirmRechargeTitle') || 'Confirmar recarga'}
          </h3>
          {/* THE AMOUNT NAMED HERE IS WHAT THE CARD IS CHARGED, never the
              subtotal: this sentence and the button next to it are the consent.
              With no tax (or no quote) `confirmQuote` is null and both read
              exactly as they did before, naming `confirmRecharge` itself. */}
          <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">
            {(t('credits.confirmRechargeBody') || 'Se cobrarán ${amount} a tu tarjeta guardada.')
              .replace('{amount}', confirmQuote?.taxAmount > 0 ? confirmQuote.total.toFixed(2) : confirmRecharge)}
          </p>
          {confirmQuote?.taxAmount > 0 && (
            <div className="mb-3">
              <ChargeBreakdown quote={confirmQuote} />
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">
                Se acreditarán ${confirmQuote.subtotal.toFixed(2)} a tu saldo.
              </p>
            </div>
          )}
          <div className="flex gap-2 mt-5">
            <button
              onClick={() => { setConfirmRecharge(null); setConfirmQuote(null) }}
              className="flex-1 py-2.5 border border-gray-300 dark:border-dark-border rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-dark-hover transition-colors"
            >
              {t('common.cancel') || 'Cancelar'}
            </button>
            <button
              onClick={confirmRechargeNow}
              className="flex-1 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition-colors"
            >
              {(t('credits.confirmRechargeBtn') || 'Cobrar ${amount}')
                .replace('{amount}', confirmQuote?.taxAmount > 0 ? confirmQuote.total.toFixed(2) : confirmRecharge)}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  )
}
