import { FormControl } from '@angular/forms';
import { passwordValidator } from './password.validator';

describe('Password requirements', () => {
  it('matches the identity password constraints', () => {
    for (const invalid of [
      'Short1!',
      'lowercase123!',
      'UPPERCASE123!',
      'NoNumbersHere!',
      'NoSpecial1234',
    ]) {
      expect(passwordValidator(new FormControl(invalid))).not.toBeNull();
    }
    expect(passwordValidator(new FormControl('ValidPassword1!'))).toBeNull();
    expect(passwordValidator(new FormControl('ValidPassword1!' + 'x'.repeat(128)))).not.toBeNull();
  });
});
