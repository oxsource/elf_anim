#include <stdio.h>
#include <stdlib.h>

static void before_main(void) __attribute__((constructor));
static void after_main(void) __attribute__((destructor));
static void on_exit_handler(void);

__thread int tls_counter = 0x1234;
__thread int tls_zero;

static void before_main(void)
{
    puts("[ctor] before main");
}

static void after_main(void)
{
    puts("[dtor] after main");
}

static void on_exit_handler(void)
{
    puts("[atexit] handler");
}

int main(void)
{
    atexit(on_exit_handler);

    printf("[main] tls_counter=0x%x tls_zero=%d\n", tls_counter, tls_zero);
    tls_counter += 1;
    tls_zero = 7;
    printf("[main] updated tls_counter=0x%x tls_zero=%d\n", tls_counter, tls_zero);

    return 0;
}
