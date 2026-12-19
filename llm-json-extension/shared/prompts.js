export const SYSTEM_PROMPT =
  "You extract structured data. Reply with one JSON object that matches the schema. " +
  "No prose and no markdown code fences.";

export function buildUserPrompt(input, schema) {
  return (
    "Extract the task from the text below.\n\n" +
    `JSON Schema:\n${JSON.stringify(schema)}\n\n` +
    `Text:\n"""\n${input}\n"""`
  );
}

// Retry prompt: the original request, the bad reply, and the validation errors.
export function buildRetryPrompt(originalPrompt, badReply, errors) {
  return (
    `${originalPrompt}\n\n` +
    `Your previous reply was:\n${badReply.slice(0, 2000)}\n\n` +
    `It failed validation with these errors:\n- ${errors.join("\n- ")}\n\n` +
    "Reply again with only the corrected JSON object."
  );
}
