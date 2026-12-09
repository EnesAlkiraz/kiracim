export interface MailMessage {
  to: string;
  subject: string;
  purpose: 'email_verify' | 'password_reset';
  token: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export class ConsoleMailer implements Mailer {
  constructor(private readonly appEnv: string) {}

  async send(message: MailMessage): Promise<void> {
    if (this.appEnv === 'local') {
      console.warn(
        `[DEV MAILER] purpose=${message.purpose} subject="${message.subject}" token=${message.token}`,
      );
      return Promise.resolve();
    }
    // Staging/Production ortamında loglarda asla ham token veya e-posta yazılmaz.
    console.warn(`[MAILER] purpose=${message.purpose} queued`);
    return Promise.resolve();
  }
}

export class MemoryMailer implements Mailer {
  public readonly sent: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }
}
