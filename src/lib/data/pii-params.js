// D5: query parameter names that usually carry personal data. Compared case-insensitively.
// Only the names are ever shown: the values never leave the fetch layer (see src/lib/pii.js).
export const PII_PARAMS = [
  'email',
  'e-mail',
  'e_mail',
  'phone',
  'tel',
  'telephone',
  'mobile',
  'firstname',
  'first_name',
  'lastname',
  'last_name',
  'fullname',
  'full_name',
  'address',
  'token',
  'password',
  'pwd',
];
