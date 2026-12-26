# Read-only static string tables and Content-Type lookup for publisher-pages-sx.
# Zero writable globals, zero relocations (PIC RIP-relative references only).

.section .rodata

.globl s_st_200, s_st_204, s_st_301, s_st_304, s_st_400, s_st_404, s_st_405
.globl s_sec_hdrs, s_cors_hdrs
.globl s_csp_none, s_csp_self
.globl s_cc_0, s_cc_1, s_cc_2, s_cc_3
.globl s_h_ct, s_h_cl, s_h_etag, s_h_loc, s_h_allow_gh, s_h_allow_gho, s_h_close, s_crlf
.globl s_ok_body, s_e400_body, s_e405_body
.globl s_healthz, s_index_json
.globl s_m_get, s_m_head, s_m_opt, s_h11, s_h10
.globl s_hn_host, s_hn_conn, s_hn_cl, s_hn_te, s_hn_inm, s_tok_close, s_tok_ka
.globl s_msg_err_args, s_msg_err_pack, s_msg_err_os

s_st_200:      .ascii "HTTP/1.1 200 OK\r\n"
.equ len_st_200, . - s_st_200
s_st_204:      .ascii "HTTP/1.1 204 No Content\r\n"
.equ len_st_204, . - s_st_204
s_st_301:      .ascii "HTTP/1.1 301 Moved Permanently\r\n"
.equ len_st_301, . - s_st_301
s_st_304:      .ascii "HTTP/1.1 304 Not Modified\r\n"
.equ len_st_304, . - s_st_304
s_st_400:      .ascii "HTTP/1.1 400 Bad Request\r\n"
.equ len_st_400, . - s_st_400
s_st_404:      .ascii "HTTP/1.1 404 Not Found\r\n"
.equ len_st_404, . - s_st_404
s_st_405:      .ascii "HTTP/1.1 405 Method Not Allowed\r\n"
.equ len_st_405, . - s_st_405

s_sec_hdrs:
    .ascii "X-Content-Type-Options: nosniff\r\n"
    .ascii "Referrer-Policy: strict-origin-when-cross-origin\r\n"
.equ len_sec_hdrs, . - s_sec_hdrs

s_cors_hdrs:
    .ascii "Access-Control-Allow-Origin: *\r\n"
    .ascii "Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n"
.equ len_cors_hdrs, . - s_cors_hdrs

s_csp_none:
    .ascii "Content-Security-Policy: default-src 'none'; script-src 'none'; style-src 'self'; img-src 'self' https://mark.sylphx.com; font-src 'self'; manifest-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests\r\n"
.equ len_csp_none, . - s_csp_none

s_csp_self:
    .ascii "Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https://mark.sylphx.com; font-src 'self'; manifest-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests\r\n"
.equ len_csp_self, . - s_csp_self

s_cc_0: .ascii "Cache-Control: no-transform\r\n"
.equ len_cc_0, . - s_cc_0
s_cc_1: .ascii "Cache-Control: public, max-age=300, stale-while-revalidate=60, no-transform\r\n"
.equ len_cc_1, . - s_cc_1
s_cc_2: .ascii "Cache-Control: max-age=3600, no-transform\r\n"
.equ len_cc_2, . - s_cc_2
s_cc_3: .ascii "Cache-Control: max-age=300, no-transform\r\n"
.equ len_cc_3, . - s_cc_3

s_h_ct:        .ascii "Content-Type: "
s_h_cl:        .ascii "Content-Length: "
s_h_etag:      .ascii "ETag: "
s_h_loc:       .ascii "Location: "
s_h_allow_gh:  .ascii "Allow: GET, HEAD\r\n"
s_h_allow_gho: .ascii "Allow: GET, HEAD, OPTIONS\r\n"
s_h_close:     .ascii "Connection: close\r\n"
s_crlf:        .ascii "\r\n"

s_ok_body:     .ascii "ok\n"
s_e400_body:   .ascii "Bad Request\n"
s_e405_body:   .ascii "Method Not Allowed\n"

s_healthz:     .ascii "/healthz"
s_index_json:  .ascii "/apps/index.json"

s_m_get:       .ascii "GET"
s_m_head:      .ascii "HEAD"
s_m_opt:       .ascii "OPTIONS"
s_h11:         .ascii "HTTP/1.1"
s_h10:         .ascii "HTTP/1.0"

s_hn_host:     .ascii "host"
s_hn_conn:     .ascii "connection"
s_hn_cl:       .ascii "content-length"
s_hn_te:       .ascii "transfer-encoding"
s_hn_inm:      .ascii "if-none-match"
s_tok_close:   .ascii "close"
s_tok_ka:      .ascii "keep-alive"

# Content-Type table (id 0..15) stored as length-prefixed pascal strings (no relocs!).
.globl ct_entry
ct_entry:
    .byte 24; .ascii "text/html; charset=utf-8"
    .byte 23; .ascii "text/css; charset=utf-8"
    .byte 30; .ascii "text/javascript; charset=utf-8"
    .byte 31; .ascii "application/json; charset=utf-8"
    .byte 28; .ascii "image/svg+xml; charset=utf-8"
    .byte 9;  .ascii "image/png"
    .byte 10; .ascii "image/webp"
    .byte 12; .ascii "image/x-icon"
    .byte 10; .ascii "font/woff2"
    .byte 9;  .ascii "font/woff"
    .byte 25; .ascii "text/plain; charset=utf-8"
    .byte 40; .ascii "application/manifest+json; charset=utf-8"
    .byte 30; .ascii "application/xml; charset=utf-8"
    .byte 24; .ascii "application/octet-stream"
    .byte 10; .ascii "image/jpeg"
    .byte 16; .ascii "application/wasm"

# Puzzled -> Tryit 301 redirect pairs: (src_len, src, dst_len, dst) with optional trailing '/'.
.globl puzzled_redirects
puzzled_redirects:
    .byte 13; .ascii "/apps/puzzled"
    .byte 18; .ascii "https://tryit.fun/"
    .byte 21; .ascii "/apps/puzzled/privacy"
    .byte 25; .ascii "https://tryit.fun/privacy"
    .byte 19; .ascii "/apps/puzzled/terms"
    .byte 23; .ascii "https://tryit.fun/terms"
    .byte 21; .ascii "/apps/puzzled/support"
    .byte 25; .ascii "https://tryit.fun/support"
    .byte 21; .ascii "/apps/zh-hant/puzzled"
    .byte 23; .ascii "https://tryit.fun/zh-HK"
    .byte 29; .ascii "/apps/zh-hant/puzzled/privacy"
    .byte 31; .ascii "https://tryit.fun/zh-HK/privacy"
    .byte 27; .ascii "/apps/zh-hant/puzzled/terms"
    .byte 29; .ascii "https://tryit.fun/zh-HK/terms"
    .byte 29; .ascii "/apps/zh-hant/puzzled/support"
    .byte 31; .ascii "https://tryit.fun/zh-HK/support"
    .byte 0

s_msg_err_args: .ascii "usage: publisher-pages [IP:]PORT DIST_PACK\n"
s_msg_err_pack: .ascii "error: invalid or unreadable SXPK bundle\n"
s_msg_err_os:   .ascii "error: OS syscall initialization failed\n"

.globl len_st_200, len_st_204, len_st_301, len_st_304, len_st_400, len_st_404, len_st_405
.globl len_sec_hdrs, len_cors_hdrs, len_csp_none, len_csp_self
.globl len_cc_0, len_cc_1, len_cc_2, len_cc_3

.section .note.GNU-stack,"",@progbits
