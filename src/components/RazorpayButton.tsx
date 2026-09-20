import { useEffect, useRef } from 'react'

const isPrerender = typeof window !== 'undefined' && Boolean((window as unknown as { __PRERENDER__?: boolean }).__PRERENDER__)

/**
 * Renders a Razorpay Payment Button. The provider's script is injected on mount
 * (client-side only) and replaces itself with the hosted button, which opens
 * Razorpay Checkout. Skipped during prerender so the build never depends on a
 * third-party script.
 */
export function RazorpayButton({ buttonId }: { buttonId: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isPrerender) return
    const el = ref.current
    if (!el) return
    el.innerHTML = ''
    // Razorpay's payment-button.js requires its script tag to live inside a
    // <form>; otherwise it raises an alert instead of rendering the button.
    const form = document.createElement('form')
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/payment-button.js'
    script.async = true
    script.setAttribute('data-payment_button_id', buttonId)
    form.appendChild(script)
    el.appendChild(form)
    return () => {
      el.innerHTML = ''
    }
  }, [buttonId])

  return <div className="razorpayButton" ref={ref} />
}
