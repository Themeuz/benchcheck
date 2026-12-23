import { useState, type InputHTMLAttributes } from 'react';
import { Button } from '../../shared/ui/Button';
import { TextField } from '../../shared/ui/Field';

/** Campo de senha com botão para mostrar o que foi digitado. */
export function PasswordField({
  label,
  error,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <TextField
        {...rest}
        label={label}
        error={error}
        type={visible ? 'text' : 'password'}
        className="pr-11"
        spellCheck={false}
        autoCapitalize="off"
      />
      <Button
        variant="ghost"
        size="sm"
        icon={visible ? 'eyeOff' : 'eye'}
        aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
        className="absolute top-[27px] right-1"
      />
    </div>
  );
}
