/* Query parser, method classifier, decimal/mem helpers & immutable literals. */
.Lparse_q:
    mov 208(%rsp), %rcx
    test %rcx, %rcx; jz .Lpq_f
    mov 200(%rsp), %rsi
    xor %r8d, %r8d
.Lpq_p:
    cmp %rcx, %r8; jae .Lpq_ok
    mov %r8, %r9
.Lpq_eq:
    cmp %rcx, %r8; jae .Lpq_f
    cmpb $61, (%rsi,%r8); je .Lpq_ge
    cmpb $38, (%rsi,%r8); je .Lpq_f
    inc %r8; jmp .Lpq_eq
.Lpq_ge:
    mov %r8, %r11; sub %r9, %r11; inc %r8
    xor %edi, %edi; xor %edx, %edx
.Lpq_v:
    cmp %rcx, %r8; jae .Lpq_ve
    movzbl (%rsi,%r8), %ebx
    cmp $38, %bl; je .Lpq_ve
    sub $48, %ebx; cmp $9, %ebx; ja .Lpq_f
    cmp $10, %edx; jae .Lpq_f
    imul $10, %rdi, %rdi; add %rbx, %rdi
    inc %edx; inc %r8; jmp .Lpq_v
.Lpq_ve:
    test %edx, %edx; jz .Lpq_f
    push %rdi; push %rsi; push %rcx; push %r8
    lea (%rsi,%r9), %rdi
    cmp $2, %r10d
    jne .Lk_lo
    cmp $4, %r11; jne .Lpq_kf
    lea .Ls_kk(%rip), %rsi; mov $4, %edx; call .Lmeq; test %eax, %eax; jz .Lpq_kf
    xor %edx, %edx; jmp .Lpq_st
.Lk_lo:
    cmp $8, %r11; jne .Lk_lo3
    lea .Ls_km(%rip), %rsi; mov $8, %edx; call .Lmeq; test %eax, %eax; jz .Lpq_kf
    xor %edx, %edx; jmp .Lpq_st
.Lk_lo3:
    cmp $3, %r11; jne .Lpq_kf
    lea .Ls_ks(%rip), %rsi; mov $3, %edx; call .Lmeq; test %eax, %eax; jz .Lk_e
    mov $1, %edx; jmp .Lpq_st
.Lk_e:
    lea .Ls_ke(%rip), %rsi; mov $3, %edx; call .Lmeq; test %eax, %eax; jz .Lk_n
    mov $2, %edx; jmp .Lpq_st
.Lk_n:
    lea .Ls_kn(%rip), %rsi; mov $3, %edx; call .Lmeq; test %eax, %eax; jz .Lpq_kf
    mov $3, %edx
.Lpq_st:
    pop %r8; pop %rcx; pop %rsi; pop %rdi
    mov $1, %eax; push %rcx; mov %edx, %ecx; shl %cl, %rax; pop %rcx
    test %rax, 160(%rsp); jnz .Lpq_f
    or %rax, 160(%rsp)
    cmp $3, %edx; je .Lpq_s3
    mov %rdi, 136(%rsp,%rdx,8); jmp .Lpq_nx
.Lpq_s3: mov %rdi, 120(%rsp)
.Lpq_nx:
    cmp %rcx, %r8; jae .Lpq_ok
    inc %r8; cmp %rcx, %r8; jae .Lpq_f; jmp .Lpq_p
.Lpq_kf: add $32, %rsp
.Lpq_f: xor %eax, %eax; ret
.Lpq_ok: mov $1, %eax; ret

.Lcls_method:
    cmp $3, %esi; jne .Lm4
    lea .Ls_get(%rip), %rsi; mov $3, %edx; call .Lmeq; test %eax, %eax; jnz .Lmg
    lea .Ls_put(%rip), %rsi; call .Lmeq; test %eax, %eax; jnz .Lmo
    jmp .Lmb
.Lm4: cmp $4, %esi; jne .Lm7
    lea .Ls_head(%rip), %rsi; mov $4, %edx; call .Lmeq; test %eax, %eax; jnz .Lmh
    lea .Ls_post(%rip), %rsi; call .Lmeq; test %eax, %eax; jnz .Lmo
    jmp .Lmb
.Lm7: cmp $7, %esi; jne .Lmb
    lea .Ls_opt(%rip), %rsi; mov $7, %edx; call .Lmeq; test %eax, %eax; jnz .Lmopt
.Lmb: mov $4, %eax; ret
.Lmg: xor %eax, %eax; ret
.Lmh: mov $1, %eax; ret
.Lmopt: mov $2, %eax; ret
.Lmo: mov $3, %eax; ret

.Lfmt_u:
    mov %rsi, %rax; mov $10, %ecx; sub $24, %rsp; lea 24(%rsp), %r11
.Lfud: xor %edx, %edx; div %rcx; add $48, %dl; dec %r11; mov %dl, (%r11); test %rax, %rax; jnz .Lfud
.Lfuc: lea 24(%rsp), %rax; cmp %rax, %r11; jae .Lfux
    mov (%r11), %dl; mov %dl, (%rdi); inc %r11; inc %rdi; jmp .Lfuc
.Lfux: add $24, %rsp; ret

.Lmcp:
    xor %ecx, %ecx
.Lmc1: cmp %edx, %ecx; jae .Lmcx; mov (%rsi,%rcx), %al; mov %al, (%rdi,%rcx); inc %ecx; jmp .Lmc1
.Lmcx: ret
.Lmcp_a: call .Lmcp; add %rdx, %rdi; ret

.Lmeq:
    xor %ecx, %ecx
.Lme1: cmp %edx, %ecx; jae .Lme_y; mov (%rdi,%rcx), %al; cmp (%rsi,%rcx), %al; jne .Lme_n; inc %ecx; jmp .Lme1
.Lme_y: mov $1, %eax; ret
.Lme_n: xor %eax, %eax; ret

.Lmeq_ci:
    xor %ecx, %ecx
.Lmec1: cmp %edx, %ecx; jae .Lme_y; movzbl (%rdi,%rcx), %eax
    cmp $65, %al; jb .Lmec2; cmp $90, %al; ja .Lmec2; add $32, %al
.Lmec2: cmp (%rsi,%rcx), %al; jne .Lme_n; inc %ecx; jmp .Lmec1

.Ls_h11:    .ascii " HTTP/1.1"
.Ls_h10:    .ascii " HTTP/1.0"
.Ls_get:    .ascii "GET"
.Ls_put:    .ascii "PUT"
.Ls_head:   .ascii "HEAD"
.Ls_post:   .ascii "POST"
.Ls_opt:    .ascii "OPTIONS"
.Ls_te:     .ascii "transfer-encoding"
.Ls_cl:     .ascii "content-length"
.Ls_hz:     .ascii "/healthz"
.Ls_idx:    .ascii "/apps/index.json"
.Ls_lo:     .ascii "/api/v1/liveops-check"
.Ls_ttl:    .ascii "/api/v1/cache-ttl"
.Ls_puz:    .ascii "/apps/puzzled"
.Ls_puz_p:  .ascii "/apps/puzzled/privacy"
.Ls_puz_t:  .ascii "/apps/puzzled/terms"
.Ls_puz_s:  .ascii "/apps/puzzled/support"
.Ls_zpuz:   .ascii "/apps/zh-hant/puzzled"
.Ls_zpuz_p: .ascii "/apps/zh-hant/puzzled/privacy"
.Ls_zpuz_t: .ascii "/apps/zh-hant/puzzled/terms"
.Ls_zpuz_s: .ascii "/apps/zh-hant/puzzled/support"
.Ls_t_en:   .ascii "https://tryit.fun/"
.Ls_t_enp:  .ascii "https://tryit.fun/privacy"
.Ls_t_ent:  .ascii "https://tryit.fun/terms"
.Ls_t_ens:  .ascii "https://tryit.fun/support"
.Ls_t_zh:   .ascii "https://tryit.fun/zh-HK"
.Ls_t_zhp:  .ascii "https://tryit.fun/zh-HK/privacy"
.Ls_t_zht:  .ascii "https://tryit.fun/zh-HK/terms"
.Ls_t_zhs:  .ascii "https://tryit.fun/zh-HK/support"
.Ls_aasa:   .ascii "/.well-known/apple-app-site-association"
.Ls_al:     .ascii "/.well-known/assetlinks.json"
.Ls_apps:   .ascii "/apps"
.Ls_apps_p: .ascii "/apps/"
.Ls_km:     .ascii "manifest"
.Ls_ks:     .ascii "sig"
.Ls_ke:     .ascii "exp"
.Ls_kn:     .ascii "now"
.Ls_kk:     .ascii "kind"
.Ls_ok:     .ascii "ok"
.Ls_j_lo1:  .ascii "{\"ok\":"
.Ls_j_lo2:  .ascii ",\"ttl\":"
.Ls_j_ttl:  .ascii "{\"max_age\":"
.Ls_e400:   .ascii "{\"error\":\"bad_request\"}"
.Ls_e404:   .ascii "{\"error\":\"not_found\"}"
.Ls_e405:   .ascii "{\"error\":\"method_not_allowed\"}"
.Ls_e503:   .ascii "{\"error\":\"static_bundle_required\"}"
.Ls_st200:  .ascii "HTTP/1.1 200 OK\r\n"
.Ls_st204:  .ascii "HTTP/1.1 204 No Content\r\n"
.Ls_st301:  .ascii "HTTP/1.1 301 Moved Permanently\r\n"
.Ls_st400:  .ascii "HTTP/1.1 400 Bad Request\r\n"
.Ls_st404:  .ascii "HTTP/1.1 404 Not Found\r\n"
.Ls_st405:  .ascii "HTTP/1.1 405 Method Not Allowed\r\n"
.Ls_st503:  .ascii "HTTP/1.1 503 Service Unavailable\r\n"
.Ls_ct_t:   .ascii "Content-Type: text/plain; charset=utf-8\r\n"
.Ls_ct_j:   .ascii "Content-Type: application/json; charset=utf-8\r\n"
.Ls_hdrs:   .ascii "X-Content-Type-Options: nosniff\r\nReferrer-Policy: strict-origin-when-cross-origin\r\n"
.Ls_loc:    .ascii "Location: "
.Ls_ag:     .ascii "Allow: GET\r\n"
.Ls_agh:    .ascii "Allow: GET, HEAD\r\n"
.Ls_agho:   .ascii "Allow: GET, HEAD, OPTIONS\r\n"
.Ls_clh:    .ascii "Content-Length: "
.Ls_crlf:   .ascii "\r\n"

.balign 64
dispatch:
