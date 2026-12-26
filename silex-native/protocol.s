/* Compact freestanding x86-64 PIC HTTP/1.1 adapter for publisher-pages.
 * Zero libc, zero writable globals, zero relocations, zero nginx, zero business math.
 * Exact parity with nginx.conf for /healthz, OPTIONS /apps/index.json, Puzzled->Tryit
 * 301 redirects, trailing-slash 301 canonicalization, plus Silex-proved liveops/TTL APIs.
 * ABI: %rdi=req, %rsi=len, %rdx=resp (512 B max), %rcx=cfg_max_manifest -> %rax=resp_len.
 */
.text
.globl sx_pub_proto
sx_pub_proto:
    push %rbx
    push %rbp
    push %r12
    push %r13
    push %r14
    push %r15
    sub $232, %rsp          /* 16-byte aligned for call dispatch */
    mov %rdi, %r12          /* req */
    mov %rsi, %r13          /* req_len */
    mov %rdx, %r14          /* resp */
    mov %rcx, %r15          /* cfg_max_manifest */

    cmp $4, %r13
    jb .Lneed_more
    xor %eax, %eax
    lea -3(%r13), %rcx
.Lfe:
    cmp %rcx, %rax
    jae .Lneed_more
    cmpl $0x0a0d0a0d, (%r12,%rax)
    je .Lfe_ok
    inc %rax
    jmp .Lfe
.Lneed_more:
    xor %eax, %eax
    jmp .Lret
.Lfe_ok:
    add $4, %rax
    mov %rax, 168(%rsp)     /* hdr_end */

    xor %ecx, %ecx
.Lrl:
    cmp %rax, %rcx
    jae .Lbad_req
    movzbl (%r12,%rcx), %edx
    test %dl, %dl
    jz .Lbad_req
    cmp $10, %dl
    je .Lbad_req
    cmp $13, %dl
    jne .Lrl_n
    cmpb $10, 1(%r12,%rcx)
    jne .Lbad_req
    jmp .Lrl_ok
.Lrl_n:
    inc %rcx
    jmp .Lrl
.Lrl_ok:
    mov %rcx, 160(%rsp)     /* rl_end */

    /* Method: 0=GET, 1=HEAD, 2=OPTIONS, 3=other known verb, 4=invalid */
    xor %ebx, %ebx
.Lsp1:
    cmp %ecx, %ebx
    jae .Lbad_req
    cmpb $32, (%r12,%rbx)
    je .Lsp1_ok
    inc %ebx
    jmp .Lsp1
.Lsp1_ok:
    test %ebx, %ebx
    jz .Lbad_req
    mov %r12, %rdi
    mov %ebx, %esi
    call .Lcls_method
    cmp $4, %eax
    je .Lbad_req
    mov %eax, %ebp

    inc %ebx
    mov %ebx, %r8d
    mov 160(%rsp), %rcx
.Lsp2:
    cmp %ecx, %ebx
    jae .Lbad_req
    movzbl (%r12,%rbx), %edx
    cmp $32, %dl
    je .Lsp2_ok
    cmp $33, %dl
    jb .Lbad_req
    cmp $127, %dl
    jae .Lbad_req
    inc %ebx
    jmp .Lsp2
.Lsp2_ok:
    mov %ebx, %r9d
    sub %r8d, %r9d
    test %r9d, %r9d
    jz .Lbad_req
    cmpb $47, (%r12,%r8)
    jne .Lbad_req
    mov %ecx, %edx
    sub %ebx, %edx
    cmp $9, %edx
    jne .Lbad_req
    lea (%r12,%rbx), %rdi
    lea .Ls_h11(%rip), %rsi
    mov $9, %edx
    call .Lmeq
    test %eax, %eax
    jnz .Lv_ok
    lea (%r12,%rbx), %rdi
    lea .Ls_h10(%rip), %rsi
    mov $9, %edx
    call .Lmeq
    test %eax, %eax
    jz .Lbad_req
.Lv_ok:
    lea (%r12,%r8), %rax
    mov %rax, 176(%rsp)     /* target_ptr */
    mov %r9, 184(%rsp)      /* target_len */

    /* Header scan: reject Transfer-Encoding, dup Content-Length, bare CR/LF, NUL, missing ':'. */
    mov 160(%rsp), %rbx
    add $2, %rbx
    mov 168(%rsp), %r10
    sub $2, %r10
    xor %r11d, %r11d
.Lhl:
    cmp %r10, %rbx
    jae .Lhd
    mov %rbx, %r8
    xor %r9d, %r9d
.Lhline:
    cmp %r10, %rbx
    jae .Lbad_req
    movzbl (%r12,%rbx), %edx
    test %dl, %dl
    jz .Lbad_req
    cmp $10, %dl
    je .Lbad_req
    cmp $13, %dl
    je .Lheol
    cmp $58, %dl
    jne .Lha
    test %r9d, %r9d
    jnz .Lha
    mov %rbx, %r9
    sub %r8, %r9
    test %r9d, %r9d
    jz .Lbad_req
.Lha:
    inc %rbx
    jmp .Lhline
.Lheol:
    cmpb $10, 1(%r12,%rbx)
    jne .Lbad_req
    test %r9d, %r9d
    jz .Lbad_req
    cmp $17, %r9d
    jne .Lchk_cl
    lea (%r12,%r8), %rdi
    lea .Ls_te(%rip), %rsi
    mov $17, %edx
    call .Lmeq_ci
    test %eax, %eax
    jnz .Lbad_req
    jmp .Lhn
.Lchk_cl:
    cmp $14, %r9d
    jne .Lhn
    lea (%r12,%r8), %rdi
    lea .Ls_cl(%rip), %rsi
    mov $14, %edx
    call .Lmeq_ci
    test %eax, %eax
    jz .Lhn
    inc %r11d
    cmp $1, %r11d
    ja .Lbad_req
.Lhn:
    add $2, %rbx
    jmp .Lhl
.Lhd:

    /* Split target on '?' and reject '#'. */
    mov 176(%rsp), %r8
    mov 184(%rsp), %r9
    mov %r9, %rbx
    xor %ecx, %ecx
.Lfq:
    cmp %r9, %rcx
    jae .Lfqd
    movzbl (%r8,%rcx), %edx
    cmp $35, %dl
    je .Lbad_req
    cmp $63, %dl
    jne .Lfqn
    cmp %r9, %rbx
    jne .Lfqn
    mov %rcx, %rbx
.Lfqn:
    inc %rcx
    jmp .Lfq
.Lfqd:
    mov %rbx, 184(%rsp)     /* path_len */
    movq $0, 192(%rsp)
    movq $0, 200(%rsp)
    cmp %r9, %rbx
    je .Lroute
    lea 1(%r8,%rbx), %rax
    mov %rax, 192(%rsp)     /* query_ptr */
    sub %rbx, %r9
    dec %r9
    mov %r9, 200(%rsp)      /* query_len */

.Lroute:
    movq $0, 208(%rsp)      /* is_head */
    movq $0, 224(%rsp)      /* ct_kind: 0=json, 1=text, 2=none */
    movq $0, 104(%rsp)      /* loc_ptr */
    movq $0, 96(%rsp)       /* loc_len */

    /* GET/HEAD /healthz */
    lea .Ls_hz(%rip), %rsi
    mov $8, %edx
    call .Lpath_eq
    test %eax, %eax
    jz .Lr_idx
    cmp $2, %ebp
    jae .Lm_gh
    mov %rbp, 208(%rsp)
    movq $1, 224(%rsp)
    lea .Ls_ok(%rip), %rsi
    mov $2, %edx
    mov %rsp, %rdi
    call .Lmcp
    mov $2, %r8d
    xor %r9d, %r9d
    jmp .Lemit

    /* GET/HEAD/OPTIONS /apps/index.json */
.Lr_idx:
    lea .Ls_idx(%rip), %rsi
    mov $16, %edx
    call .Lpath_eq
    test %eax, %eax
    jz .Lr_liveops
    cmp $2, %ebp
    je .Lopt_204
    cmp $2, %ebp
    ja .Lm_gho
    jmp .Lstatic_503
.Lopt_204:
    movq $2, 224(%rsp)
    movq $1, 208(%rsp)      /* empty body, no Content-Length */
    xor %r8d, %r8d
    mov $6, %r9d            /* 204 No Content */
    jmp .Lemit

    /* GET /api/v1/liveops-check?manifest=M&sig=S&exp=E&now=N */
.Lr_liveops:
    lea .Ls_lo(%rip), %rsi
    mov $21, %edx
    call .Lpath_eq
    test %eax, %eax
    jz .Lr_ttl
    test %ebp, %ebp
    jnz .Lm_get
    movq $0, 152(%rsp)
    mov $1, %r10d
    call .Lparse_q
    test %eax, %eax
    jz .Lbad_req
    cmpq $15, 152(%rsp)
    jne .Lbad_req
    mov 128(%rsp), %rdi     /* manifest */
    mov 136(%rsp), %rax     /* sig */
    mov 144(%rsp), %rcx     /* exp */
    mov 112(%rsp), %rdx     /* now */
    cmp $65535, %rdi
    ja .Lbad_req
    cmp $255, %rax
    ja .Lbad_req
    cmp $65535, %rcx
    ja .Lbad_req
    cmp $65535, %rdx
    ja .Lbad_req
    shl $16, %rax
    or %rax, %rdi
    shl $24, %rcx
    or %rcx, %rdi
    shl $40, %rdx
    or %rdx, %rdi
    mov %r15, %rsi
    call dispatch
    mov %rax, %r13
    mov %rsp, %rdi
    lea .Ls_j_lo1(%rip), %rsi
    mov $6, %edx
    call .Lmcp_a
    mov %r13, %rsi
    shr $32, %rsi
    and $1, %esi
    call .Lfmt_u
    lea .Ls_j_lo2(%rip), %rsi
    mov $7, %edx
    call .Lmcp_a
    mov %r13d, %esi
    call .Lfmt_u
    movb $125, (%rdi)
    inc %rdi
    sub %rsp, %rdi
    mov %rdi, %r8
    xor %r9d, %r9d
    jmp .Lemit

    /* GET /api/v1/cache-ttl?kind=K */
.Lr_ttl:
    lea .Ls_ttl(%rip), %rsi
    mov $17, %edx
    call .Lpath_eq
    test %eax, %eax
    jz .Lr_redir
    test %ebp, %ebp
    jnz .Lm_get
    movq $0, 152(%rsp)
    mov $2, %r10d
    call .Lparse_q
    test %eax, %eax
    jz .Lbad_req
    cmpq $1, 152(%rsp)
    jne .Lbad_req
    mov 128(%rsp), %rdi
    cmp $15, %rdi
    ja .Lbad_req
    mov $1, %rax
    shl $60, %rax
    or %rax, %rdi
    mov %r15, %rsi
    call dispatch
    mov %rax, %r13
    mov %rsp, %rdi
    lea .Ls_j_ttl(%rip), %rsi
    mov $11, %edx
    call .Lmcp_a
    mov %r13, %rsi
    call .Lfmt_u
    movb $125, (%rdi)
    inc %rdi
    sub %rsp, %rdi
    mov %rdi, %r8
    xor %r9d, %r9d
    jmp .Lemit

.include "protocol_util.s"
