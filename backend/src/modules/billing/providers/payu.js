export const payu=Object.freeze({name:'PAYU',enabled:false,async checkout(){throw Object.assign(new Error('Payment disabled'),{code:'PAYMENT_DISABLED'});}});
