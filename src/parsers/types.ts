export interface RawNotification {
  app?: string;
  title?: string;
  body: string;
  receivedAt?: string;
}

export interface ParsedTransaction {
  bankName: string;
  accountNumber: string | null;
  vaCode: string | null;
  direction: 'in' | 'out';
  amount: number;
  balance: number | null;
  content: string;
  referenceCode: string | null;
  occurredAt: string;
}

export interface BankParser {
  id: string;
  bankName: string;
  matches(raw: RawNotification): boolean;
  parse(raw: RawNotification): ParsedTransaction | null;
}
