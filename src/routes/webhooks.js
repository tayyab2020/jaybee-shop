const payments = require('../lib/payments');
const orders = require('../lib/orders');
const integrations = require('../lib/integrations');

async function stripe(req, res) {
  // This route runs before the locals middleware, so load the current keys here.
  try {
    await integrations.refresh();
  } catch (err) {
    console.error('Could not load payment settings', err.message);
    return res.status(500).end(); // Stripe will retry
  }
  if (!payments.stripeEnabled()) return res.status(404).end();
  let event;
  try {
    event = payments.stripeConstructEvent(req.body, req.get('stripe-signature'));
  } catch (err) {
    console.warn('Stripe webhook signature check failed:', err.message);
    return res.status(400).send('Invalid signature');
  }
  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const s = event.data.object;
      if (s.payment_status === 'paid' && s.metadata && s.metadata.order_id) {
        await orders.markPaid(Number(s.metadata.order_id), { method: 'stripe', reference: s.payment_intent || s.id, amountPence: s.amount_total });
      }
    }
    res.json({ received: true });
  } catch (err) {
    console.error('Stripe webhook handling failed', err);
    res.status(500).end(); // Stripe will retry
  }
}

module.exports = { stripe };
