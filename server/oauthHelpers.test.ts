import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isStaffAppRole, renderOAuthCallbackHtml } from './oauthHelpers';

describe('staff-only OAuth helpers', () => {
  it('allows only admin, editor, and moderator roles', () => {
    assert.equal(isStaffAppRole('admin'), true);
    assert.equal(isStaffAppRole('editor'), true);
    assert.equal(isStaffAppRole('moderator'), true);
    assert.equal(isStaffAppRole('member'), false);
    assert.equal(isStaffAppRole(null), false);
    assert.equal(isStaffAppRole(undefined), false);
  });

  it('renders custom rejection copy with safe HTML escaping and return link', () => {
    const html = renderOAuthCallbackHtml(false, 'أنت غير مسؤول أو إداري', {
      title: 'أنت غير مسؤول أو إداري',
      message: 'تسجيل الدخول مخصص للمسؤولين فقط <script>alert(1)</script>',
      returnHref: '/?auth_error=not_staff',
      errorCode: 'not_staff',
    });
    assert.ok(html.includes('أنت غير مسؤول أو إداري'));
    assert.ok(html.includes('href="/?auth_error=not_staff"'));
    assert.ok(!html.includes('<script>alert(1)</script>'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  });
});
