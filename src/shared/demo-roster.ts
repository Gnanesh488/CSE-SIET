// Fictional labels only. The login picker never reads the private record file.
export const names = ("Asha Aditya Amala Arjun Bhavana Charan Deepa Dev Esha Farhan Gita Harish " +
  "Isha Jayan Kiran Leela Mani Neha Om Priya Rohit Sara Tara Vinay Akhil Ananya Bharath Chitra " +
  "Darshan Diya Dhruv Fatima Ganesh Hema Ishaan Janani Kavya Lokesh Meera Nikhil Pallavi Pranav " +
  "Rohan Shreya Sujay Tanvi Uday Varsha Yash Zoya").split(" ");

const cohorts = [
  [0,"A",9], [0,"B",9], [1,"A",8], [1,"B",8], [2,"A",8], [2,"B",8],
] as const;
export const placements = cohorts.flatMap(([cohort,section,size]) =>
  Array.from({length:size},()=>({cohort,section,semester:String(3+2*cohort)})));

export const facultyCount = 10;
export function demoIdentifier(kind:"student"|"faculty", index:number) {
  return "DEMO-" + kind.toUpperCase() + (index ? "-" + String(index+1).padStart(2,"0") : "");
}
export function demoName(kind:"student"|"faculty", index:number) {
  return (kind==="student" ? names[index] : "Dr "+names[index+12])+" Demo";
}

export function accountChoices() {
  return [
    ...placements.map(({cohort,section},i)=>({
      id:demoIdentifier("student",i), group:"Year "+(cohort+2)+" · Section "+section,
      label:demoName("student",i),
    })),
    ...Array.from({length:facultyCount},(_,i)=>({
      id:demoIdentifier("faculty",i), group:"Faculty", label:demoName("faculty",i),
    })),
  ];
}
