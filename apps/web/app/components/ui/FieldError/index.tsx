export type FieldErrorProps = Readonly<{
  /** Referenced by the control's `aria-describedby`; required so it can be. */
  id: string;
  children: string;
}>;

/**
 * The failure of one field, right under it and closer than the group's gap. `FormGroup` draws it for its own
 * control; a field laid out some other way puts it under the control itself
 * and points `aria-describedby` / `aria-invalid` at it. `role="alert"`
 * announces it when a submit turns it up.
 */
export function FieldError({ id, children }: FieldErrorProps) {
  return (
    <p
      id={id}
      role="alert"
      className="-mt-2xs font-base text-caption font-medium tracking-latin text-urgent wrap-anywhere"
    >
      {children}
    </p>
  );
}
