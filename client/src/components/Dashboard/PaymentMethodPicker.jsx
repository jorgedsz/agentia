// "How do you want to pay?" — only for accounts that really have a choice: their
// partner collects through its own Stripe and also accepts AZUL. Everyone else
// has one processor and this renders NOTHING, so their screens do not change.
const METHODS = {
  stripe: { title: 'Stripe', desc: 'Se cobra en dólares (US$).' },
  azul: { title: 'AZUL', desc: 'Se cobra en pesos (RD$), a la tasa de venta del Banco Central.' },
}

// `light` is for the wallet page, which stays light even in dark mode.
export default function PaymentMethodPicker({ options, value, onChange, disabled, light }) {
  if (!Array.isArray(options) || options.length < 2) return null
  const selected = value || options[0]
  const dark = (classes) => (light ? '' : classes)

  return (
    <fieldset disabled={disabled} className="mb-4">
      <legend className={`block text-sm font-medium text-gray-700 mb-2 ${dark('dark:text-gray-300')}`}>Forma de pago</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((id) => (
          <label
            key={id}
            className={`flex gap-2 p-3 rounded-lg border cursor-pointer transition-colors ${selected === id
              ? `border-primary-500 bg-primary-50 ${dark('dark:bg-primary-900/20')}`
              : `bg-white border-gray-200 hover:bg-gray-50 ${dark('dark:bg-dark-card dark:border-dark-border dark:hover:bg-dark-hover')}`}`}
          >
            <input
              type="radio"
              name="payment-method"
              value={id}
              checked={selected === id}
              onChange={() => onChange(id)}
              className="mt-0.5 text-primary-600 focus:ring-primary-500"
            />
            <span>
              <span className={`block text-sm font-medium text-gray-900 ${dark('dark:text-white')}`}>{METHODS[id]?.title || id}</span>
              <span className={`block text-xs text-gray-500 ${dark('dark:text-gray-400')}`}>{METHODS[id]?.desc}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
