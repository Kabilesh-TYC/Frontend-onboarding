/** The page of a `related` record, for the types that have one (an import page needs `import.upload`). */
export const relatedPath = (related: { type: string; id: string }, canImport: boolean): string | null => {
  switch (related.type) {
    case "airport":
      return `/onboarding/airports/${related.id}`;
    case "email":
      return `/onboarding/emails/${related.id}`;
    case "inbound_email":
      return `/onboarding/replies/${related.id}`;
    case "answer_set":
      return `/onboarding/answer-sets/${related.id}`;
    case "import":
      return canImport ? `/onboarding/import/${related.id}` : null;
    default:
      return null;
  }
};
