# API del ERP: auto-recarga y tarjetas

API de servidor a servidor para que el Nebo ERP muestre, en el perfil de cada
cliente, un panel con su auto-recarga: si está activa, el umbral, el monto, con
qué procesador se cobra (Stripe o AZUL), las tarjetas guardadas y el enlace para
agregar una tarjeta AZUL con una compra mínima.

Código: `server/src/routes/erp.js`, con la validación compartida con el panel de
Sword en `server/src/services/autoRechargeConfig.js`.

## Encenderla

La API está **apagada** mientras `ERP_API_CLAVE` no exista en el entorno de Sword
(o tenga menos de 32 caracteres): todas las rutas responden `404` como si no
existieran. Para encenderla:

```sh
openssl rand -hex 32   # la clave; se pone igual en Sword y en el ERP
```

En Sword: `ERP_API_CLAVE=<clave>` y reiniciar. En el ERP, la misma clave en su
propio entorno. Para apagarla, quitar la variable y reiniciar.

## Autenticación

Cada petición lleva la clave en una de estas cabeceras:

```
X-Erp-Clave: <ERP_API_CLAVE>
Authorization: Bearer <ERP_API_CLAVE>
```

Sin clave o con una clave distinta: `401 { "error": "Clave no válida" }`.

## Límites

- 120 peticiones por minuto por IP en `/api/erp` (`429` al pasarse), más el
  límite general de la API (1000 cada 15 minutos por IP).
- Cuerpos en JSON (`Content-Type: application/json`).

## Errores

Siempre `{ "error": "<mensaje en español, se puede mostrar tal cual>" }`.

| Código | Cuándo |
|---|---|
| 400 | Datos no válidos (id, proveedor, umbral, monto, slot, cuerpo vacío) |
| 401 | Clave ausente o incorrecta |
| 403 | La cuenta no puede pagar con AZUL (enlace de compra mínima) |
| 404 | API apagada, o cliente que no existe (o es el OWNER) |
| 409 | No se puede cargar saldo ahora (hay una auto-recarga en curso o a punto de cobrarse) |
| 429 | Demasiadas peticiones |
| 500 / 502 | Error interno / pagos-azul no respondió |

Base: `https://panel.neboaiconsulting.com/api/erp` (el dominio de Sword).

---

## `GET /clients`

Lista las cuentas (todas menos el OWNER), por id ascendente.

Query (opcional): `search` (nombre, email o empresa, sin distinguir mayúsculas),
`limit` (1–500, por defecto 100), `offset` (por defecto 0).

```json
{
  "clients": [
    { "id": 19, "name": "Cliente 19", "email": "c19@ejemplo.do", "company": "JH", "role": "CLIENT" }
  ],
  "total": 1,
  "limit": 100,
  "offset": 0
}
```

`role`: `CLIENT` | `AGENCY` | `WHITELABEL`. `name` y `company` pueden ser `null`.

## `GET /clients/:id/auto-recharge`

```json
{
  "clientId": 19,
  "enabled": true,
  "threshold": 10,
  "amount": 25,
  "provider": "azul",
  "chargeProvider": "azul",
  "allowedProviders": ["stripe", "azul"],
  "cards": {
    "stripe": { "primary": { "brand": "mastercard", "last4": "4444" }, "backup": null },
    "azul":   { "primary": { "brand": "visa", "last4": "0026" }, "backup": null }
  },
  "balance": 2.5,
  "currency": "USD",
  "lastError": null,
  "lastErrorAt": null,
  "failCount": 0,
  "maxFails": 3,
  "disabledByFailures": false,
  "billingMode": "own_stripe",
  "cycleBillingEnabled": false,
  "limits": { "minAmount": 1, "maxAmount": 10000 },
  "azulCardPurchase": { "amount": 1 }
}
```

| Campo | Significado |
|---|---|
| `enabled` | La auto-recarga está activa. |
| `threshold` | Recarga cuando el saldo baja de este valor (USD). `null` si nunca se configuró. |
| `amount` | Créditos (USD) que agrega cada recarga. Si el partner cobra impuesto, la tarjeta paga ese monto **más** el impuesto. |
| `provider` | Lo que eligió la cuenta: `"stripe"`, `"azul"` o `null` (= su procesador principal). |
| `chargeProvider` | Con qué se cobra de verdad: la elección si sigue disponible, si no el procesador principal. `null` = la cuenta no tiene cobro con tarjeta (saldo manual). |
| `allowedProviders` | Procesadores que la cuenta puede usar. Plataforma: `["azul"]`. Cliente de un partner con Stripe: `["stripe"]`, o `["stripe","azul"]` si ese partner acepta AZUL. Saldo manual: `[]`. |
| `cards[p].primary / backup` | Tarjeta guardada de cada procesador permitido: solo `brand` y `last4`. `null` = no hay. `{ "brand": null, "last4": null }` = hay una guardada pero no se pudieron leer los dígitos. Si la principal es rechazada, se intenta la de respaldo **del mismo procesador**. |
| `balance` | Saldo actual en USD (puede ser negativo). |
| `lastError`, `lastErrorAt`, `failCount`, `maxFails`, `disabledByFailures` | Último rechazo, intentos fallidos seguidos y si la auto-recarga se apagó sola tras `maxFails` rechazos. |
| `cycleBillingEnabled` | La cuenta usa cobro por cortes; mientras esté activo, la auto-recarga por umbral no cobra. |
| `limits` | Rango válido para `amount`. |
| `azulCardPurchase` | Si la cuenta puede agregar tarjeta AZUL, el monto de la compra mínima (USD, antes de impuestos). `null` si no puede pagar con AZUL. |

Nunca se devuelven tokens de tarjeta (ni el `pm_…` de Stripe ni el `tarjetaId` de pagos-azul), ni la fecha de vencimiento.

## `PUT /clients/:id/auto-recharge`

Cambia cualquiera de estos campos; el que no se envía conserva su valor. Mismas
reglas que el panel de Sword:

```json
{ "enabled": true, "threshold": 10, "amount": 25, "provider": "azul" }
```

| Campo | Regla |
|---|---|
| `enabled` | `true` o `false`. Activarla exige una tarjeta guardada en el procesador que se va a cobrar, `threshold` ≥ 0 y `amount` entre `limits.minAmount` y `limits.maxAmount` (los que se envían o, si no, los guardados). Activarla pone en 0 el conteo de fallos. |
| `threshold` | Número ≥ 0. |
| `amount` | Número entre 1 y 10000; se redondea al centavo. |
| `provider` | `"stripe"`, `"azul"` o `null`. Solo uno de `allowedProviders` **que tenga tarjeta principal guardada**. `null` vuelve al procesador principal. |

Respuesta `200`: el mismo objeto que el `GET`, ya actualizado. Con cualquier dato
no válido: `400` y no se cambia nada. Cada cambio queda en el registro de
auditoría de Sword (`action: "erp.auto_recharge.update"`, actor `erp`, con los
valores de antes y los cambios).

## `POST /clients/:id/azul-card-link`

Crea el enlace de una **compra con AZUL** que guarda la tarjeta: la mínima, o el
monto que se escriba a mano (`amount`). Es para
mandárselo al cliente: lo abre, paga en la página de AZUL (Sword nunca ve el
número de la tarjeta) y, cuando AZUL aprueba, la tarjeta queda guardada para la
auto-recarga.

```json
{ "slot": "primary", "amount": 250 }
```

`amount` (opcional): créditos en USD a comprar, entre `limits.minAmount` y
`limits.maxAmount` (se redondea al centavo; fuera de rango → `400`). Sin `amount`
es la compra mínima. Si el partner cobra impuesto, la tarjeta paga ese monto más
el impuesto, y el monto completo se suma al saldo.

`slot` (opcional): `"primary"` (por defecto) o `"backup"`. Si ese lugar ya tenía
una tarjeta AZUL, la nueva la reemplaza y la anterior se retira de pagos-azul.

Respuesta `201`:

```json
{
  "clientId": 19,
  "checkoutUrl": "https://…/pagina-de-pago-de-azul",
  "purchaseId": 812,
  "amount": 1.18,
  "breakdown": { "subtotal": 1, "taxRate": 18, "taxLabel": "ITBIS", "taxAmount": 0.18, "total": 1.18 },
  "slot": "primary",
  "expiresInHours": 24
}
```

- `amount` / `breakdown.total` es lo que paga la tarjeta; `breakdown.subtotal` es
  lo que se suma al saldo del cliente (la compra mínima no se pierde: es saldo).
- AZUL cobra el equivalente en pesos (RD$) a la tasa de venta del Banco Central.
- El enlace vale 24 horas. Después, la compra se marca como no completada.
- Al pagar, el cliente vuelve a su página de pago de Sword si tiene una; si no, al panel.
- Lo que se cobra con AZUL entra al comercio AZUL de Nebo AI, no al Stripe del partner.
- `403` si la cuenta no puede pagar con AZUL; `409` si en ese momento no se puede
  cargar saldo (hay una auto-recarga en curso o a punto de cobrarse).
- Queda en auditoría como `action: "erp.azul_card_link"`.

Cualquier compra de créditos pagada con AZUL también guarda la tarjeta (si la cuenta
aún no tenía una AZUL principal); la compra mínima es para cuando el cliente no
quiere comprar más que eso.
