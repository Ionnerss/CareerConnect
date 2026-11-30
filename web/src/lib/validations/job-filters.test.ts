import { describe, expect, it } from "vitest";
import { jobFiltersSchema } from "./job-filters";

describe("jobFiltersSchema", () => {
  it("accepts empty filters", () => {
    expect(jobFiltersSchema.safeParse({}).success).toBe(true);

    expect(
      jobFiltersSchema.safeParse({
        location: "",
        minSalary: "",
        maxSalary: "",
        experienceLevel: "",
        jobType: "",
      }).success
    ).toBe(true);
  });

  it("normalizes a valid combination of filters", () => {
    const result = jobFiltersSchema.parse({
      location: "  Montreal  ",
      minSalary: "50000",
      maxSalary: "100000",
      experienceLevel: "Entry Level",
      jobType: "Internship",
    });

    expect(result).toEqual({
      location: "Montreal",
      minSalary: 50000,
      maxSalary: 100000,
      experienceLevel: "Entry Level",
      jobType: "Internship",
    });
  });

  it("rejects a minimum salary greater than maximum", () => {
    const result = jobFiltersSchema.safeParse({
      minSalary: "100000",
      maxSalary: "50000",
    });

    expect(result.success).toBe(false);
  });

  it.each(["-100", "abc", "12.345", "Infinity"])(
    "rejects invalid salary %s",
    (salary) => {
      expect(
        jobFiltersSchema.safeParse({
          minSalary: salary,
        }).success
      ).toBe(false);
    }
  );

  it("rejects unsupported experience levels", () => {
    expect(
      jobFiltersSchema.safeParse({
        experienceLevel: "Expert",
      }).success
    ).toBe(false);
  });

  it("rejects unsupported job types", () => {
    expect(
      jobFiltersSchema.safeParse({
        jobType: "Freelance",
      }).success
    ).toBe(false);
  });

  it("rejects SQL LIKE wildcard characters in locations", () => {
    expect(
      jobFiltersSchema.safeParse({
        location: "%",
      }).success
    ).toBe(false);
  });

  it("rejects duplicated URL parameter arrays", () => {
    expect(
      jobFiltersSchema.safeParse({
        jobType: ["Internship", "Contract"],
      }).success
    ).toBe(false);
  });

  it("accepts equal minimum and maximum salaries", () => {
    expect(
      jobFiltersSchema.parse({
        minSalary: "60000",
        maxSalary: "60000",
      })
    ).toMatchObject({
      minSalary: 60000,
      maxSalary: 60000,
    });
  });

  it("accepts a zero minimum salary", () => {
    expect(
      jobFiltersSchema.parse({ minSalary: "0" }).minSalary
    ).toBe(0);
  });

  it("accepts salaries with two decimal places", () => {
    expect(
      jobFiltersSchema.parse({ minSalary: "50000.50" }).minSalary
    ).toBe(50000.5);
  });

  it("accepts a minimum salary independently", () => {
    const result = jobFiltersSchema.parse({
      minSalary: "50000",
    });

    expect(result.minSalary).toBe(50000);
    expect(result.maxSalary).toBeUndefined();
  });

  it("accepts a maximum salary independently", () => {
    const result = jobFiltersSchema.parse({
      maxSalary: "100000",
    });

    expect(result.maxSalary).toBe(100000);
    expect(result.minSalary).toBeUndefined();
  });

  it("normalizes null filters to undefined", () => {
    expect(
      jobFiltersSchema.parse({
        location: null,
        minSalary: null,
        maxSalary: null,
        experienceLevel: null,
        jobType: null,
      })
    ).toEqual({
      location: undefined,
      minSalary: undefined,
      maxSalary: undefined,
      experienceLevel: undefined,
      jobType: undefined,
    });
  });

  it("normalizes whitespace-only filters", () => {
    expect(
      jobFiltersSchema.parse({
        location: "   ",
        minSalary: "   ",
        maxSalary: "   ",
        experienceLevel: "   ",
        jobType: "   ",
      })
    ).toEqual({
      location: undefined,
      minSalary: undefined,
      maxSalary: undefined,
      experienceLevel: undefined,
      jobType: undefined,
    });
  });

  it.each(["Mont_real", "Mont\\real"])(
    "rejects prohibited location characters in %s",
    (location) => {
      expect(
        jobFiltersSchema.safeParse({ location }).success
      ).toBe(false);
    }
  );

  it("accepts a location at the maximum allowed length", () => {
    expect(
      jobFiltersSchema.safeParse({
        location: "a".repeat(150),
      }).success
    ).toBe(true);
  });

  it("rejects a location exceeding the maximum length", () => {
    expect(
      jobFiltersSchema.safeParse({
        location: "a".repeat(151),
      }).success
    ).toBe(false);
  });

  it("preserves accented location names", () => {
    expect(
      jobFiltersSchema.parse({
        location: "  Montréal  ",
      }).location
    ).toBe("Montréal");
  });

  it("rejects salaries exceeding ten integer digits", () => {
    expect(
      jobFiltersSchema.safeParse({
        minSalary: "10000000000",
      }).success
    ).toBe(false);
  });

  it("rejects non-string salary inputs", () => {
    expect(
      jobFiltersSchema.safeParse({
        minSalary: 50000,
      }).success
    ).toBe(false);
  });
});