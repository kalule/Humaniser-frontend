import { describe, it, expect } from 'vitest'
import { checkoutRedirectUrl } from './checkoutRedirect'

describe('checkoutRedirectUrl', () => {
  it('keeps a Mock checkout on the current origin even when the backend link names another port', () => {
    expect(
      checkoutRedirectUrl(
        { url: 'http://localhost:3000/app/checkout/mock/mock_sess_abc', provider: 'Mock' },
        'http://localhost:4000',
      ),
    ).toBe('http://localhost:4000/app/checkout/mock/mock_sess_abc')
  })

  it('uses a real provider link unchanged', () => {
    const url = 'https://checkout.stripe.com/c/pay/cs_test_123'
    expect(checkoutRedirectUrl({ url, provider: 'Stripe' }, 'http://localhost:4000')).toBe(url)
  })
})
