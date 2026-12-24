package pl.cubetimer.app;

final class RotationTarget {
    // Degrees relative to upright portrait. Ignore diagonals and flat devices.
    static int fromAngle(int degrees, boolean naturalLandscape) {
        if (degrees < 0) return -1;
        int angle = (degrees + (naturalLandscape ? 90 : 0)) % 360;
        if (angle <= 25 || angle >= 335) return 0;
        if (Math.abs(angle - 90) <= 25) return 90;
        if (Math.abs(angle - 270) <= 25) return 270;
        return -1;
    }
}
