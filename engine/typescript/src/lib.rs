//! Takes the types out of a TypeScript file with the code that Node uses for it. Spaces take their place, so lines and
//! columns stay what they are.
use std::collections::HashSet;
use std::panic::{catch_unwind, set_hook};
use std::sync::Once;

use swc_common::{errors::Handler, sync::Lrc, FileName, SourceMap, Span, GLOBALS};
use swc_ecma_ast::{EsVersion, Ident, ImportDecl, ImportSpecifier, Module, ModuleDecl, ModuleItem};
use swc_ecma_parser::{parse_file_as_module, Syntax};
use swc_ecma_visit::{Visit, VisitWith};
use swc_ts_fast_strip::{operate, Mode, Options};

/// The names that a module uses outside of its imports.
#[derive(Default)]
struct Used(HashSet<String>);

impl Visit for Used {
    fn visit_ident(&mut self, name: &Ident) {
        self.0.insert(name.sym.to_string());
    }
    fn visit_import_decl(&mut self, _: &ImportDecl) {}
}

fn local(specifier: &ImportSpecifier) -> &Ident {
    match specifier {
        ImportSpecifier::Named(named) => &named.local,
        ImportSpecifier::Default(default) => &default.local,
        ImportSpecifier::Namespace(namespace) => &namespace.local,
    }
}

fn blank(code: &mut [u8], from: usize, to: usize) {
    for byte in &mut code[from..to] {
        if !matches!(byte, b'\n' | b'\r') {
            *byte = b' ';
        }
    }
}

/// As TypeScript does, drops imports that nothing uses: what is imported may be a type, and then it isn't there.
fn drop_unused_imports(map: &Lrc<SourceMap>, code: String) -> Option<String> {
    if !code.contains("import") {
        return Some(code);
    }
    let file = map.new_source_file(FileName::Anon.into(), code.clone());
    let module: Module = parse_file_as_module(&file, Syntax::Es(Default::default()), EsVersion::EsNext, None, &mut vec![]).ok()?;
    let mut used = Used::default();
    module.visit_with(&mut used);
    let at = |span: Span| ((span.lo - file.start_pos).0 as usize, (span.hi - file.start_pos).0 as usize);
    let mut bytes = code.into_bytes();
    for item in &module.body {
        let ModuleItem::ModuleDecl(ModuleDecl::Import(import)) = item else { continue };
        let unused: Vec<_> = import.specifiers.iter().filter(|specifier| !used.0.contains(local(specifier).sym.as_str())).collect();
        let (from, to) = at(import.span);
        // import './file' has nothing to use, and runs the file.
        if unused.is_empty() && !(import.specifiers.is_empty() && bytes[from..to].contains(&b'{')) {
            continue;
        }
        if unused.len() == import.specifiers.len() {
            blank(&mut bytes, from, to);
            bytes[from] = b';';
            continue;
        }
        for specifier in unused {
            let (from, to) = at(specifier_span(specifier));
            let next = to + bytes[to..].iter().take_while(|byte| byte.is_ascii_whitespace()).count();
            match bytes.get(next) {
                Some(b',') => blank(&mut bytes, from, next + 1),
                Some(b'}') => blank(&mut bytes, from, to),
                _ => {}
            }
        }
    }
    String::from_utf8(bytes).ok()
}

fn specifier_span(specifier: &ImportSpecifier) -> Span {
    match specifier {
        ImportSpecifier::Named(named) => named.span,
        ImportSpecifier::Default(default) => default.span,
        ImportSpecifier::Namespace(namespace) => namespace.span,
    }
}

/// `rewrite`: also what is more than a type, such as an enum or a namespace. Lines and columns change then.
pub fn javascript(source: &str, module: bool, rewrite: bool) -> Option<String> {
    let map: Lrc<SourceMap> = Default::default();
    let handler = Handler::with_emitter_writer(Box::new(std::io::sink()), Some(map.clone()));
    let mode = if rewrite { Mode::Transform } else { Mode::StripOnly };
    let options = Options { module: Some(module), mode, ..Default::default() };
    GLOBALS.set(&Default::default(), || {
        let code = operate(&map, &handler, source.into(), options).ok()?.code;
        if rewrite || !module { Some(code) } else { drop_unused_imports(&map, code) }
    })
}

/// Writes the JavaScript to `out` and returns its length, or -1 if there is none.
///
/// # Safety
/// `source` and `out` are valid for their lengths.
#[no_mangle]
pub unsafe extern "C" fn bloodcept_typescript(source: *const u8, length: usize, out: *mut u8, room: usize, module: i32, rewrite: i32) -> i64 {
    static QUIET: Once = Once::new();
    QUIET.call_once(|| set_hook(Box::new(|_| {})));
    let bytes = std::slice::from_raw_parts(source, length);
    let Ok(Some(code)) = catch_unwind(|| javascript(std::str::from_utf8(bytes).ok()?, module != 0, rewrite != 0)) else { return -1 };
    if code.len() > room {
        return -1;
    }
    std::ptr::copy_nonoverlapping(code.as_ptr(), out, code.len());
    code.len() as i64
}
