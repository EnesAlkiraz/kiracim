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
  async send(message: MailMessage): Promise<void> {
    // Loglarda ham token veya alıcı e-postası yazılmaz (KVKK / Faz 09).
    console.warn(`[MAILER] purpose=${message.purpose} subject="${message.subject}" queued`);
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
