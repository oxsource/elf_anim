#include <stdio.h>

extern __thread int tls_counter;
extern __thread int tls_zero;
extern int tls_read(void);
extern void tls_bump(void);

int main(void)
{
    printf("[tls] before tls_counter=0x%x tls_zero=%d tls_read=%d\n",
           tls_counter, tls_zero, tls_read());
    tls_bump();
    printf("[tls] after  tls_counter=0x%x tls_zero=%d tls_read=%d\n",
           tls_counter, tls_zero, tls_read());
    return 0;
}
