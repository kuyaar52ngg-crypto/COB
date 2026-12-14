export const QUESTION_LIMIT = 500;
export const HISTORY_LIMIT = 4;
export type StaffReply = {
  text: string;
  facts?: string[];
  draft?: boolean;
  source: "ai" | "local";
  link: "desk" | "delivery" | "ai";
};

export const destinations = {
  desk: ["/dispatcher", "К рейсам и заявкам"],
  delivery: ["/admin/delivery", "Настройки доставки"],
  ai: ["/admin/ai", "Настройки AI"],
} as const;
