#define SCALE 3
#define ENABLE_BONUS 1

typedef struct {
    int x;
    int y;
} Point;

#if ENABLE_BONUS
#define BONUS 5
#else
#define BONUS 0
#endif

static const char banner[] = "pipeline demo";
int global_seed = 7;

static int helper(int value)
{
    return value * SCALE + BONUS;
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
