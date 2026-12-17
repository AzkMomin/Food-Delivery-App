import { useMutation } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { SessionUser } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { useAuth } from '../../state/auth.tsx';

/** Shared form handling for the three sign-up pages. */
export function useSignupForm<T extends Record<string, unknown>>(path: string, initial: T) {
  const { setUser } = useAuth();
  const [values, setValues] = useState(initial);
  const mutation = useMutation({
    mutationFn: () => api.post<{ user: SessionUser }>(path, values),
    onSuccess: ({ user }) => setUser(user),
  });
  const errors = fieldErrors(mutation.error);

  return {
    values,
    errors,
    pending: mutation.isPending,
    /** The account was just created. */
    done: mutation.isSuccess,
    formError: mutation.error && !Object.keys(errors).length ? errorMessage(mutation.error) : null,
    set: <K extends keyof T>(key: K, value: T[K]) => setValues((v) => ({ ...v, [key]: value })),
    bind: (key: keyof T & string) => ({
      name: key,
      value: String(values[key] ?? ''),
      error: errors[key],
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValues((v) => ({ ...v, [key]: e.target.value })),
    }),
    submit: (event: FormEvent) => {
      event.preventDefault();
      mutation.mutate();
    },
  };
}
