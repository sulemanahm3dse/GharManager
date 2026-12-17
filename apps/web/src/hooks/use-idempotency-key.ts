'use client';

import { useCallback, useState } from 'react';

function createKey() {
  return crypto.randomUUID();
}

export function useIdempotencyKey() {
  const [key, setKey] = useState(createKey);

  const rotate = useCallback(() => {
    setKey(createKey());
  }, []);

  return { key, rotate };
}
