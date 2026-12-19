#pragma once
#include <cmath>

namespace CyberSkate
{
struct Vector3
{
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
    Vector3() = default;

    Vector3(float x, float y, float z) : x(x), y(y), z(z) {}

    Vector3 operator+(const Vector3& other) const
    {
        return Vector3(x + other.x, y + other.y, z + other.z);
    }

    Vector3 operator-(const Vector3& other) const
    {
        return Vector3(x - other.x, y - other.y, z - other.z);
    }

    Vector3 operator*(float scale) const
    {
        return Vector3(x * scale, y * scale, z * scale);
    }

    Vector3 operator/(float scale) const
    {
        return Vector3(x / scale, y / scale, z / scale);
    }

    Vector3& operator+=(const Vector3& other)
    {
        x += other.x;
        y += other.y;
        z += other.z;
        return *this;
    }

    float Length() const
    {
        return std::sqrt(x * x + y * y + z * z);
    }
};

inline float Distance(const Vector3& a, const Vector3& b)
{
    return (a - b).Length();
}
} // namespace CyberSkate
