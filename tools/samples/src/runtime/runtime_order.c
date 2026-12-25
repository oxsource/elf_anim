#include <stdio.h>
#include <stdlib.h>

/*
 * Several constructors / destructors with explicit priorities, plus two
 * atexit handlers registered from main.  Compile with GCC so the ordering
 * comes from real .init_array / .fini_array entries and glibc's exit path:
 *   ctors:  priority 101 → 102 → default (frame_dummy runs in between, quiet)
 *   main:   registers atexit handlers
 *   exit:   atexit handlers in reverse registration order
 *   dtors:  .fini_array walked backwards → default → 102 → 101
 */
static void ctor_first(void) __attribute__((constructor(101)));
static void ctor_second(void) __attribute__((constructor(102)));
static void ctor_default(void) __attribute__((constructor));
static void dtor_first(void) __attribute__((destructor(101)));
static void dtor_second(void) __attribute__((destructor(102)));
static void dtor_default(void) __attribute__((destructor));
static void on_exit_first(void);
static void on_exit_second(void);

static void ctor_first(void)
{
    puts("[ctor 101] first priority");
}

static void ctor_second(void)
{
    puts("[ctor 102] second priority");
}

static void ctor_default(void)
{
    puts("[ctor default] after priority ctors");
}

static void dtor_first(void)
{
    puts("[dtor 101] first priority");
}

static void dtor_second(void)
{
    puts("[dtor 102] second priority");
}

static void dtor_default(void)
{
    puts("[dtor default] before priority dtors");
}

static void on_exit_first(void)
{
    puts("[atexit 1] first registered");
}

static void on_exit_second(void)
{
    puts("[atexit 2] second registered");
}

int main(void)
{
    atexit(on_exit_first);
    atexit(on_exit_second);
    puts("[main] registered two atexit handlers");
    return 0;
}
