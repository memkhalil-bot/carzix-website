"""Real HTTP/PostgREST boundary test with synthetic JWTs; no production resources."""
import base64, hashlib, hmac, json, time, urllib.request, urllib.error
secret=b"fixture-only-postgrest-jwt-secret-12345678901234567890"
def b64(x): return base64.urlsafe_b64encode(x).rstrip(b"=")
def token(sub):
    head=b64(json.dumps({"alg":"HS256","typ":"JWT"}).encode())
    payload=b64(json.dumps({"role":"authenticated","sub":sub,"exp":int(time.time())+600}).encode())
    signing=head+b"."+payload
    return (signing+b"."+b64(hmac.new(secret,signing,hashlib.sha256).digest())).decode()
def call(name, body, sub=None, expected=(200,)):
    headers={"Content-Type":"application/json"}
    if sub: headers["Authorization"]="Bearer "+token(sub)
    req=urllib.request.Request("http://127.0.0.1:3000/rpc/"+name,data=json.dumps(body).encode(),headers=headers)
    try:
        with urllib.request.urlopen(req,timeout=8) as r:
            status=r.status; result=json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        status=e.code; result=e.read().decode()
    assert status in expected, (name,status,result)
    return result
owner="10000000-0000-0000-0000-000000000001"
rep="10000000-0000-0000-0000-000000000003"
other="10000000-0000-0000-0000-000000000002"
viewer="10000000-0000-0000-0000-000000000004"
call("erp_field_management",{},None,(401,403,404))
call("erp_field_management",{},rep,(401,403))
call("erp_field_sales_summary",{},viewer,(401,403))
assert call("erp_field_management",{},owner)["can_set_rates"]
assert call("erp_field_sales_capabilities",{},rep)["invoices"]
catalog=call("erp_field_invoice_catalog",{"p_customer_id":"60000000-0000-0000-0000-000000000001"},rep)
assert catalog["custody"][0]["quantity_held"]==7 and catalog["prices"][0]["unit_price"]==25
assert "average_cost" not in json.dumps(catalog)
assert call("erp_field_sales_summary",{"p_own_only":True},other)["inventory_value_qar"] is None
call("set_rep_product_commission",{"p_employee_id":"00000000-0000-0000-0000-000000000003","p_variant_id":"20000000-0000-0000-0000-000000000001","p_rate":99,"p_expected_rate":None},rep,(401,403))
print("PASS: HTTP JWT calls, anonymous and cross-role denial, own custody and approved price")
