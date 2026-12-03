export interface BrokerOverview {
  version: string;
  node: string;
  totals: { messages: number; ready: number; unacked: number };
  publishRate: number;
  deliverRate: number;
}
