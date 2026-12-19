//! The app itself (`ui/`, React), carried inside the hub as one packed file (`ui/scripts/pack.mjs` writes it, build.rs embeds it) and served on both of
//! its doors: the hub's own port (the desktop shell, a browser on this machine with the hub's token) and the paired browser's (webingress.rs).
//! A hub built without it has an empty pack: `present()` is false and both doors answer as they did before.
use crate::auth::Req;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::LazyLock;

static PACK: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/app.pack"));
const MAGIC: &[u8] = b"BPUI1\n";

struct File { mime: String, body: &'static [u8], gzipped: bool }
#[derive(Default)]
struct App { files: HashMap<String, File>, page_headers: String }

static APP: LazyLock<App> = LazyLock::new(|| read(PACK).unwrap_or_default());

fn read(pack: &'static [u8]) -> Option<App> {
    let rest = pack.strip_prefix(MAGIC)?;
    let (len, rest) = rest.split_at_checked(4)?;
    let (index, bodies) = rest.split_at_checked(u32::from_le_bytes(len.try_into().ok()?) as usize)?;
    let index: Value = serde_json::from_slice(index).ok()?;
    let files = index["files"].as_object()?.iter().map(|(path, f)| {
        let (start, len) = (f[1].as_u64()? as usize, f[2].as_u64()? as usize);
        Some((path.clone(), File { mime: f[0].as_str()?.to_string(), body: bodies.get(start..start.checked_add(len)?)?, gzipped: f[3] == 1 }))
    }).collect::<Option<HashMap<_, _>>>()?;
    let scripts: String = index["scripts"].as_array()?.iter().filter_map(Value::as_str).map(|h| format!(" '{h}'")).collect();
    Some(App { files, page_headers: headers(&scripts) })
}

/// The app's own policy. Scripts run from its files and from the page's inline ones by hash, never from anything a message says. Styles may be inline:
/// the diff view, the terminal and the code view put theirs in at run time. WebAssembly draws the terminal and reads spreadsheets.
fn headers(scripts: &str) -> String {
    format!("Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'{scripts}; style-src 'self' 'unsafe-inline'; \
img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' blob: data:; manifest-src 'self'; \
frame-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'\r\n\
X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n")
}

pub fn present() -> bool { APP.files.contains_key("/index.html") }

/// The answer to a GET of one of the app's files, or of a page it draws itself (`/<hub>/<thread>`, `/settings/...`): any other path a browser opens as a
/// page. The caller has checked the credential. None: not the app's.
pub fn reply(req: &Req) -> Option<Vec<u8>> {
    if !present() || !matches!(req.method.as_str(), "GET" | "HEAD") { return None }
    let route = req.route();
    let (file, cache) = match APP.files.get(route).filter(|_| route != "/index.html") {
        // a hashed name never changes its bytes
        Some(f) if route.starts_with("/assets/") => (f, "private, max-age=31536000, immutable"),
        Some(f) => (f, "private, no-cache"),
        None if is_page(req) => (APP.files.get("/index.html")?, "private, no-store"),
        None => return None,
    };
    let mut extra = format!("Cache-Control: {cache}\r\n{}", APP.page_headers);
    let takes_gzip = req.header("accept-encoding").split(',').any(|e| e.split(';').next().is_some_and(|e| e.trim().eq_ignore_ascii_case("gzip")));
    let plain;
    let body: &[u8] = if file.gzipped && !takes_gzip {
        use std::io::Read;
        let mut v = vec![]; flate2::read::GzDecoder::new(file.body).read_to_end(&mut v).ok()?; plain = v; &plain
    } else { file.body };
    if file.gzipped { extra.push_str("Vary: Accept-Encoding\r\n"); if takes_gzip { extra.push_str("Content-Encoding: gzip\r\n") } }
    Some(crate::wire::response_for("200 OK", &file.mime, &extra, if req.method == "HEAD" { b"" } else { body }))
}

/// A page the app draws: what a browser asks for as a document, at a path with no file ending.
pub fn is_page(req: &Req) -> bool {
    let route = req.route();
    req.header("accept").contains("text/html") && !route.starts_with("/assets/") && !route.rsplit('/').next().unwrap_or("").contains('.')
}

/// The hub's own port, opened with `?token=` (the desktop shell does): the token becomes the cookie every later request carries, and the page opens again
/// without it, so it stays in no address or history.
pub fn sign_in(req: &Req) -> Option<Vec<u8>> {
    let token = req.param("token");
    if !present() || req.method != "GET" || token.is_empty() || !is_page(req) { return None }
    if !token.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~')) { return None }
    // a path that a browser would read as another site's (`//host`) goes home instead
    let to = if req.route().starts_with("//") || req.route().contains('\\') { "/" } else { req.route() };
    Some(crate::wire::response_for("303 See Other", "text/plain", &format!("Cache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nLocation: {to}\r\nSet-Cookie: bp_token={token}; Path=/; HttpOnly; SameSite=Strict\r\n"), b""))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn pack(files: &[(&str, &str, &[u8], u8)]) -> &'static [u8] {
        let (mut index, mut bodies) = (serde_json::Map::new(), vec![]);
        for (path, mime, body, gz) in files { index.insert(path.to_string(), serde_json::json!([mime, bodies.len(), body.len(), gz])); bodies.extend_from_slice(body) }
        let index = serde_json::json!({"scripts":["sha256-abc="],"files":index}).to_string();
        let mut v = MAGIC.to_vec(); v.extend((index.len() as u32).to_le_bytes()); v.extend(index.as_bytes()); v.extend(bodies); v.leak()
    }
    #[test] fn a_pack_reads_back_and_a_broken_one_is_no_app() {
        let app = read(pack(&[("/index.html", "text/html", b"<p>", 0), ("/assets/a.js", "application/javascript", b"1+1", 0)])).unwrap();
        assert_eq!((app.files["/index.html"].body, app.files["/assets/a.js"].body), (&b"<p>"[..], &b"1+1"[..]));
        assert!(app.page_headers.contains("script-src 'self' 'wasm-unsafe-eval' 'sha256-abc=';"), "{}", app.page_headers);
        assert!(!app.page_headers.contains("script-src 'self' 'unsafe-inline'"));
        assert!(read(b"").is_none() && read(b"BPUI1\n").is_none());
        let whole = pack(&[("/index.html", "text/html", b"<p>", 0)]); assert!(read(&whole[..whole.len() - 1]).is_none(), "cut short");
    }
    fn get(target: &str, accept: &str) -> Req { Req::new("GET", target, vec![("accept".into(), accept.into())]) }
    #[test] fn a_page_is_a_document_with_no_file_ending() {
        for t in ["/", "/5fc0/t1", "/settings/general"] { assert!(is_page(&get(t, "text/html,*/*")), "{t}") }
        assert!(!is_page(&get("/5fc0/t1", "*/*")), "a fetch is not a page");
        for t in ["/assets/gone.js", "/assets/gone", "/favicon.svg"] { assert!(!is_page(&get(t, "text/html")), "{t}") }
    }
}
