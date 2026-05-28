export type NotificationMessage = {
  title: string;
  description?: string;
  fields?: Array<{
    name: string;
    value: string;
  }>;
};
