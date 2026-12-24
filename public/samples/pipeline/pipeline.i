# 0 "public/samples/src/pipeline/pipeline.c"
# 0 "<built-in>"
# 0 "<command-line>"
# 1 "/usr/include/stdc-predef.h" 1 3 4
# 0 "<command-line>" 2
# 1 "public/samples/src/pipeline/pipeline.c"



typedef struct {
    int x;
    int y;
} Point;







static const char banner[] = "pipeline demo";
int global_seed = 7;

static int helper(int value)
{
    return value * 3 + 5;
}

int compute(Point p)
{
    int sum = helper(p.x) + helper(p.y);
    return sum + global_seed;
}

int main(void)
{
    Point p = {2, 4};
    int result = compute(p);

    return banner[0] == 'p' ? result : 0;
}
