"""Actual local Supabase Auth, PostgREST, Storage test. Never connect remotely."""
import os, json, urllib.request, urllib.error, uuid, subprocess, time, base64
from urllib.parse import urlsplit, quote
url=os.environ["API_URL"].rstrip("/")
db=os.environ["DB_URL"]
assert urlsplit(url).hostname in ("127.0.0.1","localhost")
assert urlsplit(db).hostname in ("127.0.0.1","localhost")
anon=os.environ.get("ANON_KEY") or os.environ["PUBLISHABLE_KEY"]
service=os.environ.get("SERVICE_ROLE_KEY") or os.environ["SECRET_KEY"]
def request(path, body=None, token=None, key=None, method=None, expected=(200,), mime="application/json", raw=False):
    headers={"apikey":key or anon}
    if token: headers["Authorization"]="Bearer "+token
    if body is not None: headers["Content-Type"]=mime
    data=body if isinstance(body,bytes) else (None if body is None else json.dumps(body).encode())
    req=urllib.request.Request(url+path,data=data,headers=headers,method=method)
    try:
        with urllib.request.urlopen(req,timeout=15) as r:
            status=r.status; output=r.read()
    except urllib.error.HTTPError as e:
        status=e.code; output=e.read()
    assert status in expected,(path,status,output[:400])
    return output if raw else (json.loads(output) if output else None)
def sql(statement):
    subprocess.run(["psql",db,"-v","ON_ERROR_STOP=1","-c",statement],check=True,stdout=subprocess.DEVNULL)
def create_account(num):
    email=f"field-{num}-{uuid.uuid4().hex[:8]}@example.test"
    password="Fixture-only-"+uuid.uuid4().hex+"!"
    user=request("/auth/v1/admin/users",{"email":email,"password":password,"email_confirm":True},token=service,key=service,expected=(200,201))
    user_id=str(uuid.UUID(user["id"]))
    sql(f"UPDATE public.employees SET auth_user_id='{user_id}' WHERE id='00000000-0000-0000-0000-00000000000{num}'")
    session=request("/auth/v1/token?grant_type=password",{"email":email,"password":password})
    assert session["user"]["id"]==user_id
    return session["access_token"]
def rpc(name,body,token,expected=(200,)):
    return request("/rest/v1/rpc/"+name,body,token=token,expected=expected)
owner=create_account(1)
other=create_account(2)
rep=create_account(3)
viewer=create_account(4)
assert not rpc("erp_field_sales_capabilities",{},rep)["invoices"]
rpc("start_work_session",{"p_lat":25,"p_lng":51},rep,(401,403))
sql("UPDATE erp_field_private.release_control SET enabled=true")
assert rpc("erp_field_sales_capabilities",{},rep)["invoices"]
assert rpc("erp_field_management",{},owner)["can_set_rates"]
rpc("erp_field_management",{},rep,(401,403))
rpc("erp_field_sales_summary",{},viewer,(401,403))
catalog=rpc("erp_field_invoice_catalog",{"p_customer_id":"60000000-0000-0000-0000-000000000001"},rep)
assert catalog["custody"][0]["quantity_held"]==7 and catalog["prices"][0]["unit_price"]==25
assert "average_cost" not in json.dumps(catalog)
rpc("start_work_session",{"p_lat":25,"p_lng":51},rep)
visit=rpc("record_field_visit",{"p_request_id":str(uuid.uuid4()),"p_customer_id":None,"p_new_customer":{"name":"Actual Auth fixture","phone":"55500000","contact_name":"Fixture"},"p_purpose":"prospecting","p_outcome":"follow_up","p_notes":"test","p_next_date":None,"p_lat":25,"p_lng":51,"p_address":"test","p_competitor":None,"p_competitor_notes":None},rep)
visit=str(uuid.UUID(visit))
path="visits/"+visit+"/"+str(uuid.uuid4())+".png"
png=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jNoUAAAAASUVORK5CYII=")
object_url="/storage/v1/object/erp-visit-photos/"+quote(path,safe="/")
request(object_url,png,token=rep,expected=(200,201),mime="image/png")
rpc("attach_field_visit_photo",{"p_visit_id":visit,"p_path":path,"p_caption":"fixture"},rep,(200,204))
signed_path="/storage/v1/object/sign/erp-visit-photos/"+quote(path,safe="/")
signed=request(signed_path,{"expiresIn":60},token=rep)
assert signed.get("signedURL") or signed.get("signedUrl")
request(signed_path,{"expiresIn":60},token=other,expected=(400,401,403,404))
request("/storage/v1/object/public/erp-visit-photos/"+quote(path,safe="/"),expected=(400,401,403,404))
signed_url=signed.get("signedURL") or signed.get("signedUrl")
if signed_url.startswith("/object/"): signed_url="/storage/v1"+signed_url
assert request(signed_url,raw=True)==png
print("PASS: actual Supabase password login, real JWT role enforcement, customer visit, private photo upload, signed download and cross-rep denial")
