import { describe, expect, it } from 'vitest';
import { mailHref } from './links';

describe('mailHref', () => {
  it('links a plain address', () => {
    expect(mailHref('sam@example.com')).toBe('mailto:sam@example.com');
    expect(mailHref('  first.last+job@mail.example.co.uk ')).toBe('mailto:first.last+job@mail.example.co.uk');
  });
  it.each(['a@b.com?cc=evil@x.com', 'a@b.com&bcc=x@y.com', 'a@b.com,c@d.com', 'a@b.com;c@d.com', 'a@b.com\r\nBcc: x@y.com', 'a@b.com%0ABcc:x@y.com', 'a b@c.com', '<a@b.com>', 'javascript:alert(1)', 'a@b', '@b.com', '', 'a@b.com/../x'])('refuses %j', (v) => {
    expect(mailHref(v)).toBeUndefined();
  });
  it('handles nothing', () => {
    expect(mailHref(undefined)).toBeUndefined();
    expect(mailHref(null)).toBeUndefined();
  });
});
