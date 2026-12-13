// Platform transactional email only. Never use Founder mailbox credentials.
export function readSmtpConfig(env = process.env) {
  const host = env.SMTP_HOST?.trim();
  if (!host) return null;
  const port = Number(env.SMTP_PORT || 587);
  const secure = env.SMTP_SECURE === 'true';
  if (!Number.isInteger(port) || port < 1 || port > 65535 ||
      !['true', 'false', undefined].includes(env.SMTP_SECURE)) throw new Error('Invalid platform SMTP configuration');
  const from = env.SMTP_FROM_EMAIL?.trim();
  const name = env.SMTP_FROM_NAME || 'BlueCode OS';
  if (!from || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from) || /[\r\n]/.test(name)) throw new Error('Invalid platform SMTP sender');
  if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASS)) throw new Error('Incomplete platform SMTP authentication');
  if (env.NODE_ENV === 'production' && !env.SMTP_USER) throw new Error('Production SMTP requires authentication');
  return { from: {name, address: from}, transport: { host, port, secure,
    requireTLS: !secure && env.NODE_ENV === 'production',
    ...(env.SMTP_USER ? {auth: {user: env.SMTP_USER, pass: env.SMTP_PASS}} : {}),
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    logger: false, debug: false, disableFileAccess: true, disableUrlAccess: true,
    tls: {rejectUnauthorized: true} } };
}
export function createTransactionalMailer({env = process.env, createTransport} = {}) {
  let transport;
  return { async sendPasswordResetOtp({email, otp}) {
    if (typeof email !== 'string' || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) throw new Error('Invalid recovery email input');
    const config = readSmtpConfig(env);
    if (!config) throw new Error('Platform SMTP unavailable');
    try {
      if (!transport) {
        const factory = createTransport || (await import('nodemailer')).default.createTransport;
        transport = factory(config.transport);
      }
      const result = await transport.sendMail({from: config.from, to: email, subject: 'BlueCode OS password recovery', text: `Your password recovery code is ${otp}. It expires in 5 minutes. If you did not request this code, ignore this email.`, disableFileAccess: true, disableUrlAccess: true});
      if (!result?.accepted?.some(address => typeof address === 'string' && address.toLowerCase() === email.toLowerCase())) throw new Error('Recipient not accepted');
    } catch { throw new Error('Platform SMTP delivery failed'); }
  }};
}
