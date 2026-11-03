/**
 * One look for every e-mail the portal sends: university logo and name, the website's green theme, a common footer.
 * Templates build their body and hand it to `branded()`, or use emailHeader()/emailFooter() around their own markup.
 * sendEmail() also wraps anything that has not been through here, so a mail can never go out unbranded.
 */
const BRAND = {
  green: '#08A064',
  greenDark: '#078052',
  forest: '#153D30',
  ink: '#263238',
  soft: '#F5F8F6',
  softGreen: '#E5EEE9',
  line: '#E2EAE5',
  muted: '#64748B'
};

const FONT = "'Plus Jakarta Sans', 'Segoe UI', Arial, Helvetica, sans-serif";
const MARKER = 'data-dypiu-mail="1"';

const siteBase = () => (process.env.PUBLIC_SITE_URL || 'https://intranet.dypiu.ac.in').replace(/\/+$/, '');
const logoUrl = () => process.env.EMAIL_LOGO_URL || `${siteBase()}/recruitment/logo.dypiu.png`;

/** Opening tag of the card. Pair with emailFooter(), which closes it. */
const EMAIL_OPEN = `<div ${MARKER} style="font-family:${FONT};max-width:650px;margin:0 auto;border:1px solid ${BRAND.line};border-radius:12px;overflow:hidden;background-color:#ffffff;color:${BRAND.ink};">`;

function emailHeader(subtitle = 'Recruitment Cell') {
  return `
      <div style="height:5px;background-color:${BRAND.green};line-height:5px;font-size:0;">&nbsp;</div>
      <div style="background-color:#ffffff;padding:16px 28px;border-bottom:1px solid ${BRAND.line};">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation">
          <tr>
            <td width="1" style="padding-right:14px;vertical-align:middle;">
              <img src="${logoUrl()}" alt="D Y Patil International University" height="56" style="display:block;height:56px;width:auto;border:0;" />
            </td>
            <td style="vertical-align:middle;">
              <div style="font-size:16px;font-weight:800;color:${BRAND.forest};letter-spacing:0.2px;">D Y PATIL INTERNATIONAL UNIVERSITY</div>
              <div style="font-size:12px;color:${BRAND.muted};margin-top:2px;">Akurdi, Pune &middot; Think | Thrive | Transform</div>
            </td>
          </tr>
        </table>
      </div>
      <div style="background-color:${BRAND.forest};color:#ffffff;padding:10px 28px;font-size:13px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">${subtitle}</div>`;
}

function emailFooter() {
  return `
      <div style="background-color:${BRAND.soft};border-top:1px solid ${BRAND.line};padding:16px 28px;font-size:12px;line-height:1.6;color:${BRAND.muted};">
        <strong style="color:${BRAND.forest};">Recruitment Cell, D Y Patil International University</strong><br />
        Sector 29, Nigdi Pradhikaran, Akurdi, Pune &middot;
        <a href="https://www.dypiu.ac.in" style="color:${BRAND.greenDark};text-decoration:none;">www.dypiu.ac.in</a> &middot;
        <a href="mailto:careers@dypiu.ac.in" style="color:${BRAND.greenDark};text-decoration:none;">careers@dypiu.ac.in</a><br />
        This is an automated message from the recruitment portal. Please do not share your login details with anyone.
      </div>
    </div>`;
}

/** A complete mail: header, body (padded), footer. */
function branded(subtitle, bodyHtml) {
  return `${EMAIL_OPEN}${emailHeader(subtitle)}
      <div style="padding:28px;font-size:14.5px;line-height:1.65;color:${BRAND.ink};">${bodyHtml}</div>${emailFooter()}`;
}

/** Wraps html that is not yet branded (including full documents); branded mails pass through unchanged. */
function ensureBranded(html, subtitle = 'Recruitment Cell') {
  const source = String(html || '');
  if (source.includes(MARKER)) return source;
  const body = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(source);
  return branded(subtitle, body ? body[1] : source);
}

/** Green call-to-action button, used by credential and portal mails. */
const button = (href, label) =>
  `<a href="${href}" style="display:inline-block;background-color:${BRAND.greenDark};color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:800;font-size:14px;">${label}</a>`;

module.exports = { BRAND, FONT, EMAIL_OPEN, MARKER, emailHeader, emailFooter, branded, ensureBranded, button };
