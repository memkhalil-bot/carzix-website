-- Extend fixture to match the observed live daily closing and generic return columns.
ALTER TABLE public.daily_closings ADD COLUMN closing_date date, ADD COLUMN total_collections numeric DEFAULT 0, ADD COLUMN notes text;
CREATE TABLE public.sales_returns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),invoice_id uuid REFERENCES public.sales_invoices(id));
GRANT SELECT,INSERT,UPDATE ON public.sales_returns TO authenticated;
