import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FormField } from './FormField';

describe('ERP FormField rendering', () => {
  it('renders a real input with an associated label and required attribute', () => {
    const html = renderToStaticMarkup(<FormField id="email" label="Email" type="email" required />);
    expect(html).toContain('for="email"');
    expect(html).toContain('id="email"');
    expect(html).toContain('required=""');
  });
  it('supports select options without nesting them inside an input', () => {
    const html = renderToStaticMarkup(<FormField label="Customer" as="select"><option value="1">Customer</option></FormField>);
    expect(html).toContain('<select');
    expect(html).toContain('<option value="1">Customer</option>');
  });
  it('renders existing custom controls without a void input wrapper', () => {
    const html = renderToStaticMarkup(<FormField label="Employee" as="custom"><input type="text" defaultValue="Example" /></FormField>);
    expect(html.match(/<input\b/g)).toHaveLength(1);
    expect(html).toContain('value="Example"');
  });
});
