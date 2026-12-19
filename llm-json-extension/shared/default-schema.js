// The schema the model must follow. Edit this to change what gets extracted.
export const TASK_SCHEMA = {
  type: "object",
  required: ["title", "priority", "due_date", "tags"],
  additionalProperties: false,
  properties: {
    title: { type: "string" },
    priority: { type: "string", enum: ["low", "medium", "high"] },
    due_date: { type: ["string", "null"] }, // ISO date YYYY-MM-DD, or null
    tags: { type: "array", items: { type: "string" } },
  },
};
